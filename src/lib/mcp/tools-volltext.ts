/**
 * @fileoverview MCP-Werkzeuge `volltext_erschliessen` und `transkript_umhaengen`
 * (Welle Q1, Konzept „Originale verarbeiten, ablegen und zeigen" §15).
 *
 * @description
 * - `volltext_erschliessen`: fuer Markdown-Dateien mit `original_url` (eine
 *   Datei, ein Stapel oder ein Ordner seitenweise) das Original ueber die
 *   Adresse transkribieren. Nichts wird abgelegt; das Transkript haengt am Twin
 *   der Datei, `fulltext_status` steht in der Datei. Ablauf: `volltext-anstossen.ts`.
 * - `transkript_umhaengen`: das Transkript einer schon transkribierten PDF an
 *   die Dokument-Datei uebertragen; Paare liefert der Aufrufer (Manifest des
 *   Katalog-Agenten). Ablauf: `transkript-umhaengen.ts`.
 *
 * Stufe und Annotationen stehen in `WERKZEUG_RECHTE` (beide `mitgestalten`).
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { getShadowTwinsBySourceIds } from '@/lib/repositories/shadow-twin-repo'
import { jeEintrag, markdownDateienImOrdner, stosseVolltextAn, type VolltextDatei } from '@/lib/volltext/volltext-anstossen'
import { haengeTranskriptUm } from '@/lib/volltext/transkript-umhaengen'
import { BEGRUENDUNG, mitProtokoll } from './protokoll'
import { freigabeFuerBrueckenquelle } from './bruecke-freigabe'
import { resolveFolderIdByPath } from './resolve-folder'
import { JOB_HINWEIS, resolveSourceItem, type ResolvedSource } from './tools-erschliessen-shared'
import { SOURCE_INPUTS } from './tools-transformation'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail, requireLibrary, requireProvider } from './tool-shared'

/** Parallele Storage-Zugriffe je Aufruf (OneDrive ~0,3–0,5 s je Lesen/Schreiben). */
const GLEICHZEITIG = 6
const UMHAENGEN_MAX = 100

const fehlerText = (fehler: unknown) => (fehler instanceof Error ? fehler.message : String(fehler))

/** Registriert beide Werkzeuge (siehe Datei-Kommentar). */
export function registerVolltextTools(server: McpServer): void {
  server.registerTool(
    'volltext_erschliessen',
    {
      title: 'Volltext ueber die Adresse erschliessen (SCHREIBT, langlaufend)',
      description:
        'Fuer Markdown-Dateien mit original_url (GENAU eine Adresse als Text): KnowledgeScout laedt das Original nur in den ' +
        'Arbeitsspeicher (Schutz gegen interne Adressen, Drosselung je Host, Wiederholung), schickt es an Mistral OCR und ' +
        'legt das Transkript am Twin der Datei ab (_<Datei>.md/<Datei>.md). Im Ordner und im Web-Speicher landet nichts, auch ' +
        'keine Seitenbilder. In der Datei setzt es nur fulltext_status (requested → done | failed) und bei failed fulltext_error ' +
        '(Grund: http_status, html_statt_datei, leer, typ_unpassend, zeitgrenze …). Nur PDF. Eine Liste, eine leere oder ' +
        'ungueltige Adresse ist ein Befund. Dateien ohne original_url werden uebersprungen, Dateien mit Transkript auch ' +
        '(erzwingen: true erschliesst neu). Ordner: nur Markdown-Dateien direkt darin, seitenweise (limit, cursor). ' +
        'Danach Volltext in die Suche: index_aktualisieren. Antwortet sofort mit jobIds. SCHREIBT; nur nach Bestaetigung.',
      inputSchema: z.object({
        libraryId: LIBRARY_ID,
        ...SOURCE_INPUTS,
        ordnerPfad: z.string().min(1).optional().describe('ALTERNATIVE: library-relativer Ordner — alle Markdown-Dateien direkt darin'),
        limit: z.number().int().min(1).max(50).optional().describe('Nur mit ordnerPfad: Dateien je Aufruf (Vorgabe 20)'),
        cursor: z.string().min(1).optional().describe('Nur mit ordnerPfad: naechsterCursor der vorigen Antwort'),
        erzwingen: z.boolean().optional().describe('true = auch Dateien mit vorhandenem Transkript neu erschliessen (ersetzt es)'),
        zielsprache: z.string().min(2).max(5).optional().describe('Sprache des Auftrags (Vorgabe de); das Transkript bleibt in Originalsprache'),
        begruendung: BEGRUENDUNG,
      }).strict(),
    },
    async ({ libraryId, sourceId, quellPfad, sourceIds, ordnerPfad, limit, cursor, erzwingen, zielsprache, begruendung }) => {
      try {
        return await mitProtokoll({ werkzeug: 'volltext_erschliessen', libraryId, akteur: mcpUserEmail(), begruendung, sourceId }, async () => {
          const userEmail = mcpUserEmail()
          const library = await requireLibrary(userEmail, libraryId)
          const provider = await requireProvider(userEmail, libraryId)
          const einzeln = Boolean(sourceId || quellPfad || sourceIds?.length)
          if (einzeln === Boolean(ordnerPfad)) throw new Error('Entweder sourceId/quellPfad/sourceIds ODER ordnerPfad angeben')
          if (!ordnerPfad && (limit !== undefined || cursor !== undefined)) throw new Error('limit und cursor gelten nur mit ordnerPfad')

          let dateien: VolltextDatei[]
          let seite: { gesamt: number; naechsterCursor: string | null } | null = null
          if (ordnerPfad) {
            const folderId = await resolveFolderIdByPath(provider, ordnerPfad)
            const r = await markdownDateienImOrdner({ provider, folderId, limit: limit ?? 20, cursor })
            dateien = r.dateien
            seite = { gesamt: r.gesamt, naechsterCursor: r.naechsterCursor }
          } else {
            const ziele = sourceIds?.length ? sourceIds.map((id) => ({ id })) : [{ id: sourceId, pfad: quellPfad }]
            dateien = await Promise.all(ziele.map((z) => resolveSourceItem(provider, z.id, 'pfad' in z ? z.pfad : undefined)))
          }

          const twins = await getShadowTwinsBySourceIds({ libraryId, sourceIds: dateien.map((d) => d.itemId) })
          const zeilen = await jeEintrag(dateien, GLEICHZEITIG, async (datei) => {
            try {
              const freigabe = await freigabeFuerBrueckenquelle(library, datei.itemId, undefined)
              return await stosseVolltextAn({ libraryId, userEmail, provider, datei, twin: twins.get(datei.itemId), erzwingen, zielsprache, freigabe, libraryConfig: library.config })
            } catch (fehler) {
              return { quelle: datei.name, sourceId: datei.itemId, fehler: fehlerText(fehler) }
            }
          })
          const zaehle = (p: (z: (typeof zeilen)[number]) => boolean) => zeilen.filter(p).length
          return jsonResult({
            ok: zaehle((z) => 'fehler' in z || ('befund' in z && !!z.befund)) === 0,
            gestartet: zaehle((z) => 'jobId' in z && !!z.jobId),
            uebersprungen: zaehle((z) => 'uebersprungen' in z && !!z.uebersprungen),
            befunde: zaehle((z) => 'befund' in z && !!z.befund),
            gescheitert: zaehle((z) => 'fehler' in z),
            dateien: zeilen,
            ...(seite ? { ordner: { pfad: ordnerPfad, ...seite } } : {}),
            weg: 'Original nur im Arbeitsspeicher (sichererAbruf) → Mistral OCR → Transkript am Twin der Datei; nichts abgelegt',
            naechsterSchritt: 'job_status je jobId; fertig steht fulltext_status: done in der Datei. Danach index_aktualisieren, damit der Volltext in die Suche kommt.',
            hinweis: JOB_HINWEIS,
          })
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  const DATEI = z.object({
    id: z.string().min(1).optional().describe('Storage-Id'),
    pfad: z.string().min(1).optional().describe('ALTERNATIVE: library-relativer Pfad'),
  }).strict()

  server.registerTool(
    'transkript_umhaengen',
    {
      title: 'Transkript einer PDF an die Dokument-Datei uebertragen (SCHREIBT)',
      description:
        'Uebertraegt das vorhandene Transkript einer PDF an eine Markdown-Datei mit original_url — ohne neuen OCR-Lauf. Die Paare ' +
        '(quelle = PDF, ziel = Dokument-Datei) kommen vom Aufrufer, z. B. aus dem Manifest des Katalog-Agenten; KnowledgeScout ' +
        'ordnet nichts selbst zu. Je Paar geprueft: Quelle hat ein Transkript, Ziel ist Markdown mit genau einer Adresse in ' +
        'original_url und hat noch KEIN Transkript (sonst Befund ziel_hat_transkript, nichts ueberschrieben; derselbe Text = ' +
        'schon_umgehaengt). Geschrieben: fulltext_status: done in die Ziel-Datei, Transkript am Twin des Ziels mit Herkunft ' +
        '(moved_from_source_id, moved_from_source_name, moved_at). Der PDF-Twin bleibt unberuehrt; die PDF erst danach loeschen. ' +
        `Hoechstens ${UMHAENGEN_MAX} Paare je Aufruf. SCHREIBT; nur nach Bestaetigung.`,
      inputSchema: z.object({
        libraryId: LIBRARY_ID,
        paare: z.array(z.object({ quelle: DATEI, ziel: DATEI }).strict()).min(1).max(UMHAENGEN_MAX),
        begruendung: BEGRUENDUNG,
      }).strict(),
    },
    async ({ libraryId, paare, begruendung }) => {
      try {
        return await mitProtokoll({ werkzeug: 'transkript_umhaengen', libraryId, akteur: mcpUserEmail(), begruendung }, async () => {
          const userEmail = mcpUserEmail()
          const library = await requireLibrary(userEmail, libraryId)
          const provider = await requireProvider(userEmail, libraryId)
          type Paar = (typeof paare)[number]
          type Aufgeloest = { ok: true; quelle: ResolvedSource; ziel: ResolvedSource } | { ok: false; fehler: string; paar: Paar }
          const aufgeloest = await jeEintrag(paare, GLEICHZEITIG, async (paar): Promise<Aufgeloest> => {
            try {
              const quelle = await resolveSourceItem(provider, paar.quelle.id, paar.quelle.pfad)
              const ziel = await resolveSourceItem(provider, paar.ziel.id, paar.ziel.pfad)
              return { ok: true, quelle, ziel }
            } catch (fehler) {
              return { ok: false, fehler: fehlerText(fehler), paar }
            }
          })
          const ids = aufgeloest.flatMap((a) => (a.ok ? [a.quelle.itemId, a.ziel.itemId] : []))
          const twins = await getShadowTwinsBySourceIds({ libraryId, sourceIds: [...new Set(ids)] })
          const zeilen = await jeEintrag(aufgeloest, GLEICHZEITIG, async (a) => {
            if (!a.ok) return { quelle: a.paar.quelle.pfad ?? a.paar.quelle.id, ziel: a.paar.ziel.pfad ?? a.paar.ziel.id, fehler: a.fehler }
            const kopf = { quelle: a.quelle.name, ziel: a.ziel.name, zielId: a.ziel.itemId }
            try {
              return { ...kopf, ...(await haengeTranskriptUm({ library, userEmail, provider, quelle: a.quelle, ziel: a.ziel, twins })) }
            } catch (fehler) {
              return { ...kopf, fehler: fehlerText(fehler) }
            }
          })
          const zaehle = (wert: string) => zeilen.filter((z) => 'ergebnis' in z && z.ergebnis === wert).length
          const gescheitert = zeilen.filter((z) => 'fehler' in z).length
          return jsonResult({
            ok: gescheitert === 0 && zaehle('befund') === 0,
            umgehaengt: zaehle('umgehaengt'),
            schonUmgehaengt: zaehle('schon_umgehaengt'),
            befunde: zaehle('befund'),
            gescheitert,
            paare: zeilen,
            naechsterSchritt: 'Danach index_aktualisieren fuer die Ziel-Dateien, damit der Volltext in die Suche kommt; die PDFs erst loeschen, wenn alle Paare umgehaengt sind.',
          })
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
