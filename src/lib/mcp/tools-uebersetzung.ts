/**
 * @fileoverview MCP-Werkzeuge `uebersetzung_lesen` und `uebersetzung_korrigieren` (29.11.2026).
 *
 * @description
 * Der Reiter „Uebersetzungen" im Archiv zeigt je Sprache Original und Uebersetzung
 * je Feld und Abschnitt und laesst sie von Hand korrigieren. Ueber die Bruecke gab
 * es nur das Ausloesen (`dokument_uebersetzen`). Diese beiden Werkzeuge rufen
 * denselben Dienst wie der Reiter (`src/lib/doc-translations/service.ts`, ADR 0007):
 * lesen darf, wer die Library oeffnen darf; aendern nur Owner und Moderation.
 * Gilt fuer Dokumente der Galerie und fuer Seiten der Website gleichermassen.
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { isModeratorOrOwner } from '@/lib/repositories/library-members-repo'
import { loadDocTranslations, mutateDocTranslation, retranslateDocLocale } from '@/lib/doc-translations/service'
import { BEGRUENDUNG, mitProtokoll } from './protokoll'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail, requireLibrary } from './tool-shared'
import { AKTION_NACH_MUTATION, AKTION_WERTE, MAX_ZEICHEN_VORGABE, STAND_WERTE, uebersetzungsSicht, zielAusZeile } from './uebersetzung-sicht'

const SOURCE_ID = z.string().min(1).describe('Storage-Id der Quelle (= fileId des Galerie-Eintrags, aus dokumente_auflisten)')
const SPRACHE = z.string().min(2).max(5)

export function registerUebersetzungTools(server: McpServer): void {
  server.registerTool(
    'uebersetzung_lesen',
    {
      title: 'Uebersetzungen eines Galerie-Eintrags ansehen',
      description:
        'Zeigt die Uebersetzungen eines publizierten Dokuments oder einer Seite der Website — dieselbe Sicht wie der ' +
        'Reiter „Uebersetzungen" im Archiv. OHNE `sprache`: Uebersicht je Sprache (jobStand, Zaehler maschinell | ' +
        'von_hand | ueberholt | fehlt, verwaiste Korrekturen). MIT `sprache`: je Feld und je Abschnitt des Seitentexts ' +
        'eine Zeile mit original, uebersetzung, stand und — wenn von Hand korrigiert — der maschinellen Fassung. ' +
        '`stand` filtert (z. B. ["ueberholt","fehlt"] = was Arbeit ist), `zeile` liefert genau eine. ueberholt = das ' +
        `Original hat sich seit der Uebersetzung geaendert. Texte ueber maxZeichen (Vorgabe ${MAX_ZEICHEN_VORGABE}) ` +
        'werden gekuerzt und so gekennzeichnet. Die Kennung `zeile` ist der Schluessel fuer uebersetzung_korrigieren. Liest nur.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        sourceId: SOURCE_ID,
        sprache: SPRACHE.optional().describe('Zielsprache (z. B. it); ohne Angabe nur die Uebersicht aller Sprachen'),
        stand: z.array(z.enum(STAND_WERTE)).min(1).max(STAND_WERTE.length).optional().describe('Nur Zeilen in diesem Stand (nur mit sprache)'),
        zeile: z.string().min(1).optional().describe('Nur diese Zeile, z. B. field:title oder section:3 (nur mit sprache)'),
        maxZeichen: z.number().int().min(100).max(60000).optional().describe(`Kuerzt lange Texte (Vorgabe ${MAX_ZEICHEN_VORGABE})`),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ libraryId, sourceId, sprache, stand, zeile, maxZeichen }) => {
      try {
        const userEmail = mcpUserEmail()
        const library = await requireLibrary(userEmail, libraryId)
        if ((stand !== undefined || zeile !== undefined) && sprache === undefined) {
          throw new Error('stand und zeile brauchen eine sprache — ohne sprache kommt nur die Uebersicht')
        }
        const state = await loadDocTranslations(library, sourceId, await isModeratorOrOwner(libraryId, userEmail))
        return jsonResult(uebersetzungsSicht(state, { sprache, stand, zeile, maxZeichen }))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'uebersetzung_korrigieren',
    {
      title: 'Uebersetzung gezielt korrigieren (SCHREIBT)',
      description:
        'Aendert EINE Zeile einer Uebersetzung (Kennung `zeile` aus uebersetzung_lesen) oder uebersetzt eine Sprache neu. ' +
        'aktion korrigieren: `text` ersetzt die Uebersetzung dieses Felds oder Abschnitts; die Zeile gilt danach als von ' +
        'Hand korrigiert und bleibt bei jedem Neu-Uebersetzen und Neu-Einlesen stehen. Bei Seiten der Website muessen ' +
        'Sektions-Marker, Gliederung und Bild-Adressen des Abschnitts erhalten bleiben, sonst Fehler. verwerfen: nimmt ' +
        'eine Korrektur zurueck, die maschinelle Fassung gilt wieder (auch fuer orphan:<n>, eine verwaiste Korrektur). ' +
        'behalten: erklaert eine ueberholte Zeile fuer weiterhin gueltig. neu_uebersetzen: startet den Job fuer die ' +
        'ganze Sprache (Sprachmodell, ohne `zeile`; Hand-Korrekturen bleiben), Stand mit job_status. Die Antwort zeigt ' +
        'die Zeile nach der Aenderung. Wirkt sofort in Galerie und Website. Nur Owner und Moderation, nur nach ' +
        'Bestaetigung durch den Menschen.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        sourceId: SOURCE_ID,
        sprache: SPRACHE.describe('Zielsprache der Uebersetzung (z. B. it)'),
        aktion: z.enum(AKTION_WERTE).describe('korrigieren | verwerfen | behalten | neu_uebersetzen'),
        zeile: z.string().min(1).optional().describe('field:<schluessel>, section:<n> oder orphan:<n>; Pflicht ausser bei neu_uebersetzen'),
        text: z.string().min(1).optional().describe('Neue Uebersetzung der Zeile; Pflicht bei korrigieren'),
        begruendung: BEGRUENDUNG,
      },
      annotations: { readOnlyHint: false },
    },
    async ({ libraryId, sourceId, sprache, aktion, zeile, text, begruendung }) => {
      try {
        return await mitProtokoll(
          { werkzeug: 'uebersetzung_korrigieren', libraryId, akteur: mcpUserEmail(), begruendung, sourceId },
          async () => {
            const userEmail = mcpUserEmail()
            const library = await requireLibrary(userEmail, libraryId)
            if (!(await isModeratorOrOwner(libraryId, userEmail))) {
              throw new Error(`Nur Owner und Moderation der Library ${libraryId} duerfen Uebersetzungen aendern`)
            }
            if (aktion === 'neu_uebersetzen') {
              if (zeile !== undefined || text !== undefined) throw new Error('neu_uebersetzen gilt fuer die ganze Sprache — ohne zeile und ohne text')
              const jobId = await retranslateDocLocale({ library, fileId: sourceId, locale: sprache, userEmail })
              return jsonResult({ aktion, sprache, jobId, hinweis: 'Job laeuft — Stand mit job_status, danach uebersetzung_lesen.' })
            }
            if (zeile === undefined) throw new Error(`zeile ist Pflicht bei ${aktion} — Kennung aus uebersetzung_lesen`)
            if (aktion === 'korrigieren' && text === undefined) throw new Error('text ist Pflicht bei korrigieren')
            if (aktion !== 'korrigieren' && text !== undefined) throw new Error(`text gehoert nur zu korrigieren, nicht zu ${aktion}`)
            const target = zielAusZeile(zeile)
            await mutateDocTranslation({ library, fileId: sourceId, locale: sprache, action: AKTION_NACH_MUTATION[aktion], target, value: text, userEmail })
            const state = await loadDocTranslations(library, sourceId, true)
            // Eine verworfene verwaiste Korrektur hat danach keine Zeile mehr — dann nur die Zaehler.
            const sicht = uebersetzungsSicht(state, target.kind === 'orphan' ? {} : { sprache, zeile, maxZeichen: 60000 })
            return jsonResult({ aktion, sprache, zeile, ...sicht })
          },
        )
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
