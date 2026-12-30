/**
 * @fileoverview MCP-Werkzeug: `dokument_felder_setzen` (B2).
 *
 * @description
 * Setzt flache Felder und Tags an publizierten Dokumenten — Twin-Frontmatter
 * UND Meta-Dokument, in dieser Reihenfolge. Anlass: die Fokus-Markierung von
 * rund 30 Massnahmen (Tag `fokus`), die sonst 30 Klicks im Frontmatter-Editor
 * waeren. Die `_`-Twin-Ordner bleiben fuer datei_patchen gesperrt; hier
 * schreibt die Bruecke ueber denselben Dienst wie die App.
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { parseFacetDefs } from '@/lib/chat/dynamic-facets'
import { createMarkdownWithFrontmatter } from '@/lib/markdown/compose'
import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { patchChunkFelder, patchMetaDokumentFelder } from '@/lib/repositories/doc-meta-felder'
import { getShadowTwinsBySourceIds } from '@/lib/repositories/shadow-twin-repo'
import { selectShadowTwinArtifact } from '@/lib/shadow-twin/shadow-twin-select'
import { ShadowTwinService } from '@/lib/shadow-twin/store/shadow-twin-service'
import { BEGRUENDUNG, mitProtokoll } from './protokoll'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail, requireLibrary, requireProvider } from './tool-shared'
import { ersetzeText, wendeFelderAn, type ErsetzungsErgebnis } from './website-felder'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import { getMetaByFileId } from '@/lib/repositories/vector-repo'
import { meldeSeitenAenderung } from '@/lib/website/website-meldung'

const MAX_STAPEL = 30
const SKALAR = z.union([z.string(), z.number(), z.boolean()])
const ERSETZUNG = z.object({
  alt: z.string().min(3).describe('Text, wie er jetzt dasteht (woertlich)'),
  neu: z.string().describe('Text, der an seine Stelle tritt'),
})

interface Zeile {
  sourceId: string
  quelle?: string
  geaendert?: Record<string, unknown>
  metaDokument?: 'aktualisiert' | 'nicht_publiziert'
  /** Welle C: Chunks, die dieselben Felder nachgezogen haben (Meta und Chunks laufen nicht auseinander). */
  chunks?: number
  /** 2.77.0: Seitentext geaendert — Galerie-Text und Abschnitte folgen erst mit index_aktualisieren. */
  textGeaendert?: boolean
  /** 2.77.0: Ersetzungen ohne Treffer an dieser Quelle. */
  nichtGefunden?: string[]
  fehler?: string
}

export function registerWebsiteFelderTool(server: McpServer): void {
  server.registerTool(
    'dokument_felder_setzen',
    {
      title: 'Flache Felder/Tags an Dokumenten setzen (SCHREIBT)',
      description:
        'Setzt flache Frontmatter-Felder (`felder`, Skalare) und ergaenzt/entfernt Listeneintraege ' +
        '(`listen`, `entfernen`, z. B. tags: ["fokus"]) an bis zu 30 Quellen. Schreibt zuerst das ' +
        'Frontmatter der Transformation am Twin, dann das Meta-Dokument (docMetaJson + gespiegelte ' +
        'Facetten) und dieselben Felder an den Chunks (zeilen[].chunks) — alles oder nichts je Quelle. Gesperrt: Felder, die die Pipeline rechnet ' +
        '(prioritaets_index, bewertung_*) und Pflichtfelder des Typs. Ist die Quelle nicht publiziert, ' +
        'wird nur der Twin geaendert und die Zeile sagt es. `ersetzen` (2.77.0) ersetzt woertlich Text im ' +
        'Seitentext und in Text-Feldern der Transformation (z. B. einen vom Modell verkuerzten Link); ' +
        'Ersetzungen ohne Treffer nennt zeilen[].nichtGefunden. Hat sich der Seitentext geaendert ' +
        '(zeilen[].textGeaendert), folgen Galerie-Text und Abschnitte erst mit index_aktualisieren. ' +
        'Nur nach Bestaetigung durch den Menschen.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        sourceIds: z.array(z.string().min(1)).min(1).max(MAX_STAPEL).describe('Storage-Ids der Quellen'),
        felder: z.record(SKALAR).optional().describe('Skalare setzen, flache snake_case-Keys'),
        listen: z.record(z.array(z.string().min(1)).min(1)).optional().describe('Listeneintraege ergaenzen'),
        entfernen: z.record(z.array(z.string().min(1)).min(1)).optional().describe('Listeneintraege entfernen'),
        ersetzen: z.array(ERSETZUNG).min(1).max(20).optional()
          .describe('Woertlich ersetzen, im Seitentext und in Text-Feldern (gleiche Ersetzungen fuer alle sourceIds)'),
        zielsprache: z.string().min(2).max(5).optional().describe('Sprache der Transformation (Default de)'),
        begruendung: BEGRUENDUNG,
      },
    },
    async ({ libraryId, sourceIds, felder, listen, entfernen, ersetzen, zielsprache, begruendung }) => {
      try {
        return await mitProtokoll(
          { werkzeug: 'dokument_felder_setzen', libraryId, akteur: mcpUserEmail(), begruendung },
          async () => {
            if (!felder && !listen && !entfernen && !ersetzen) throw new Error('felder, listen, entfernen oder ersetzen ist Pflicht')
            const userEmail = mcpUserEmail()
            const library = await requireLibrary(userEmail, libraryId)
            const provider = await requireProvider(userEmail, libraryId)
            const ort = indexOrtFuer(library)
            const sprache = zielsprache ?? 'de'
            const facetten = parseFacetDefs(library).map((def) => def.metaKey)
            const twins = await getShadowTwinsBySourceIds({ libraryId, sourceIds })

            const zeilen: Zeile[] = []
            for (const sourceId of sourceIds) {
              try {
                const doc = twins.get(sourceId)
                if (!doc) throw new Error('Kein Twin in MongoDB — Quelle zuerst erschliessen oder publizieren')
                const artefakt = selectShadowTwinArtifact(doc, 'transformation', sprache)
                if (!artefakt?.record.markdown) throw new Error(`Keine Transformation (${sprache}) am Twin`)
                const { meta, body } = parseFrontmatter(artefakt.record.markdown)
                const typ = typeof meta['detailViewType'] === 'string' ? meta['detailViewType'] : null
                const feldPatch = wendeFelderAn(meta, { felder, listen, entfernen }, typ)
                const text: ErsetzungsErgebnis = ersetzen
                  ? ersetzeText(feldPatch.meta, body, ersetzen, typ)
                  : { meta: feldPatch.meta, body, geaendert: {}, textGeaendert: false, nichtGefunden: [] }
                const geaendert = { ...feldPatch.geaendert, ...text.geaendert }
                const hinweise = {
                  ...(text.textGeaendert ? { textGeaendert: true } : {}),
                  ...(text.nichtGefunden.length > 0 ? { nichtGefunden: text.nichtGefunden } : {}),
                }
                if (Object.keys(geaendert).length === 0 && !text.textGeaendert) {
                  zeilen.push({ sourceId, quelle: doc.sourceName, geaendert: {}, ...hinweise })
                  continue
                }
                const twin = new ShadowTwinService({
                  library, userEmail, sourceId, sourceName: doc.sourceName, parentId: doc.parentId, provider,
                })
                await twin.upsertMarkdown({
                  kind: 'transformation', targetLanguage: artefakt.targetLanguage,
                  templateName: artefakt.templateName, markdown: createMarkdownWithFrontmatter(text.body, text.meta),
                })
                const vorher = (await getMetaByFileId(ort, sourceId))?.docMetaJson
                const publiziert = await patchMetaDokumentFelder(ort, sourceId, geaendert, facetten)
                const nachher = publiziert ? (await getMetaByFileId(ort, sourceId))?.docMetaJson : undefined
                if (nachher) await meldeSeitenAenderung({ library, akteur: userEmail, name: doc.sourceName, vorher, nachher })
                // Welle C: Index folgt dem Twin — die Chunks tragen die Facettenwerte als Kopie.
                const chunks = publiziert ? await patchChunkFelder(ort, sourceId, geaendert) : 0
                zeilen.push({
                  sourceId, quelle: doc.sourceName, geaendert,
                  metaDokument: publiziert ? 'aktualisiert' : 'nicht_publiziert',
                  ...(publiziert ? { chunks } : {}),
                  ...hinweise,
                })
              } catch (error) {
                zeilen.push({ sourceId, fehler: error instanceof Error ? error.message : String(error) })
              }
            }
            const mitText = zeilen.filter((z) => z.textGeaendert).map((z) => z.sourceId)
            return jsonResult({
              zeilen,
              geaendert: zeilen.filter((z) => (z.geaendert && Object.keys(z.geaendert).length > 0) || z.textGeaendert).length,
              gescheitert: zeilen.filter((z) => z.fehler).length,
              ...(mitText.length > 0
                ? { naechsterSchritt: `Seitentext an ${mitText.length} Quelle(n) geaendert — index_aktualisieren mit diesen sourceIds, damit Galerie-Text und Abschnitte dem Twin folgen` }
                : {}),
            })
          },
        )
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
