/**
 * @fileoverview MCP-Werkzeug `dokument_lesen` (Welle K1): die Lesersicht eines Eintrags.
 *
 * @description
 * Neben `dokumente_auflisten` (Feldzeilen der Galerie) liest dieses Werkzeug
 * EIN Meta-Dokument so, wie Galerie-Karte und Session-Detail es zeigen:
 * Cover, Anhaenge als Paare, Folien mit und ohne Adresse, Galeriebilder,
 * Stand (`upsertedAt`) und die oeffentliche Adresse — oder den Grund, warum es
 * keine gibt. Kein Markdown-Body (dafuer `artefakt_lesen`). Liest nur.
 * Mapping in `lesersicht.ts` (reine Funktionen, getestet).
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { getMetaByFileId } from '@/lib/repositories/vector-repo'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import { isCoCreatorOrOwner } from '@/lib/repositories/library-members-repo'
import { personAlsText } from '@/lib/urheberschaft/person'
import { personenAmStueck } from '@/lib/urheberschaft/personen'
import { galerieAdresse, lesersichtAusMeta } from './lesersicht'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail, requireLibrary, requireProvider } from './tool-shared'
import { resolveSourceItem } from './tools-erschliessen-shared'

export function registerDokumentLesenTool(server: McpServer): void {
  server.registerTool(
    'dokument_lesen',
    {
      title: 'Lesersicht eines Galerie-Eintrags',
      description:
        'Liest EIN Meta-Dokument des Index (die Lesersicht, nicht das Twin-Frontmatter): Titel, Typ, ' +
        'Veroeffentlichungs-Stand, coverImageUrl/coverThumbnailUrl, Anhaenge als Paare (Name, Adresse), ' +
        'folien { anzahl, mitAdresse, ohneAdresse: [Seitenzahlen] }, Anzahl Galeriebilder, upsertedAt und ' +
        'galerieAdresse (/explore/<slug>?doc=…) oder null mit Grund. original (Q2) nach derselben Regel wie Buch- und ' +
        'Sitzungsansicht: anzeige (link | copy | none), originalOeffnen (Adresse des Knopfs „Original öffnen“ oder null), ' +
        'url { adresse, art: pdf | quelle } (Knopf „PDF öffnen“ bzw. „Quelle öffnen“) und fundstelle { beschriftung, adresse } ' +
        'oder null. Ob ein PDF hochgeladen wurde, sagt job_status (originale.pdf). Formen, die nicht passen (slides als ' +
        'Text), stehen in hinweise. hochgeladenVon und aufbereitetVon: Anzeigename der Person, „nicht bekannt“ oder „noch nicht aufbereitet“ ' +
        '(null fuer Personen ohne mitgestalten; nie E-Mail-Adressen). Damit ist das Pruefkriterium einer Welle ueber die Bruecke lesbar, ' +
        'ohne Blick in Galerie oder Datenbank. Kein Markdown-Body (artefakt_lesen). Liest nur.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        sourceId: z.string().min(1).optional().describe('Storage-Id der Quelle (= fileId des Eintrags)'),
        pfad: z.string().min(1).optional().describe('ALTERNATIVE: library-relativer Pfad der Quelldatei'),
      },
    },
    async ({ libraryId, sourceId, pfad }) => {
      try {
        const userEmail = mcpUserEmail()
        const library = await requireLibrary(userEmail, libraryId)
        const quelle = pfad
          ? await resolveSourceItem(await requireProvider(userEmail, libraryId), undefined, pfad)
          : null
        const fileId = quelle?.itemId ?? sourceId
        if (!fileId) throw new Error('sourceId oder pfad ist Pflicht')
        const doc = await getMetaByFileId(indexOrtFuer(library), fileId)
        // Welle Z1: Namen (nie E-Mail-Adressen) nur fuer Mitgestaltende.
        const personen = (await isCoCreatorOrOwner(libraryId, userEmail))
          ? await personenAmStueck({ libraryId, sourceId: fileId, name: quelle?.name ?? null, holeProvider: () => requireProvider(userEmail, libraryId) })
          : null
        const personenFelder = {
          hochgeladenVon: personen ? personAlsText(personen.hochgeladen) : null,
          aufbereitetVon: personen ? personAlsText(personen.aufbereitet) : null,
        }
        if (!doc) {
          return jsonResult({
            sourceId: fileId, quelle: quelle?.name ?? null, vorhanden: false, ...personenFelder,
            hinweis: 'Kein Meta-Dokument zu dieser Quelle — der Eintrag steht nicht in der Galerie (dokument_publizieren oder index_aktualisieren mit nurPublizierte: false)',
          })
        }
        const roh = doc as unknown as Record<string, unknown>
        return jsonResult({
          sourceId: fileId,
          quelle: typeof roh['fileName'] === 'string' ? roh['fileName'] : (quelle?.name ?? null),
          vorhanden: true,
          ...personenFelder,
          ...lesersichtAusMeta(roh),
          ...galerieAdresse(library.config, roh),
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
