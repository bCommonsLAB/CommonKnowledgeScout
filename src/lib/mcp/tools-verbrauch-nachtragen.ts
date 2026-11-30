/**
 * @fileoverview MCP-Werkzeug `verbrauch_nachtragen` (Welle K5, schreibt).
 *
 * @description
 * Zwei Modi fuer den Altbestand einer Library:
 * - `messwerte`: alle Eintraege des Secretary (`GET /api/metrics`) als
 *   `gemessen` nachtragen, soweit sie eine Job-Kennung tragen;
 * - `hochrechnen`: was ohne Messwert erschlossen wurde, aus gemessenen Laeufen
 *   gleicher Art schaetzen und als `hochgerechnet` ablegen.
 *
 * `vorschau` ist die Vorgabe: Sie rechnet alles und schreibt nichts. Nur der
 * Owner; jede Ausfuehrung steht mit Begruendung im Aktions-Protokoll.
 *
 * @module mcp
 */

import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { listeAlleLibraries } from '@/lib/admin/alle-libraries'
import { resolveLibrarySecretaryConfig } from '@/lib/external-jobs/secretary-url'
import { getCollectionNameForLibrary } from '@/lib/repositories/vector-repo'
import { leseSecretaryMesswerte } from '@/lib/secretary/metrics'
import { rechneAltbestandHoch } from '@/lib/verbrauch/hochrechnung-lauf'
import { trageMesswerteNach, type MesswertSeite } from '@/lib/verbrauch/nachtrag-messwerte-lauf'
import type { Library } from '@/types/library'
import { hochrechnungAntwort, messwerteAntwort } from './verbrauch-nachtrag-antwort'
import { BEGRUENDUNG, mitProtokoll } from './protokoll'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail, requireLibrary, requireOwner } from './tool-shared'

const BESCHREIBUNG =
  'Traegt den Verbrauch des Altbestands einer Library nach. vorschau ist die VORGABE (true): rechnet alles, schreibt nichts; ' +
  'erst vorschau: false schreibt. Reihenfolge: ERST modus "messwerte", DANN modus "hochrechnen" — sonst wird geschaetzt, was ' +
  'gemessen vorliegt. ' +
  'modus "messwerte": blaettert durch alle Eintraege des Secretary zu dieser Library (optional von/bis) und legt jeden mit ' +
  'Job-Kennung als gemessen ab — dieselben Eintraege wie erschliessung_verbrauch_lesen, erkennbar an secretaryProzessId; was ' +
  'schon gespeichert ist, zaehlt als schonVorhanden. Schritt aus dem Prozessor: pdf, audio, video, office → extraktion; rag → ' +
  'einbettung; image-analyzer → bildanalyse; text2image → cover; transformer → transformation (der Secretary kann eine ' +
  'Uebersetzung nicht von einer Transformation unterscheiden: nachgetragene Uebersetzungen stehen unter transformation); media ' +
  '(Aufloesen und Laden von Web-Quellen, kein Modell) wird uebersprungen; ein unbekannter Prozessor wird nicht geraten, er steht ' +
  'unter nicht_zugeordnet und in unbekannteProzessoren. Eintraege ohne Job-Kennung lassen sich nicht ablegen (ohneJob); ein Eintrag, ' +
  'der selbst nicht stimmt (keine Lauf-Kennung, Zeile ohne Menge), wird uebersprungen und mit Grund genannt (fehlerhaft). Traegt die ' +
  'Library schon eine Hochrechnung, sagt die Antwort, dass sie durch neue Messwerte veraltet ist (hochrechnungVeraltet). OCR-Laeufe ' +
  'vor Welle K3 trugen den Platzhalter „1 Token": Menge 0, die Seitenzahl ist dort unbekannt (seitenUnbekannt). ' +
  'modus "hochrechnen": zaehlt am Bestand (Twins, Index — ohne Dateiinhalte), was erschlossen wurde, und schaetzt je Schritt nur, ' +
  'wo das Artefakt da ist UND es fuer Quelle und Schritt keinen gemessenen Eintrag gibt. Preis: je Seite bzw. Sekunde, wenn die ' +
  'Menge an der Quelle gespeichert ist, sonst je Stueck: Extraktion je Dokument (ein Job), getrennt nach Art (pdf, aufnahme = Audio und ' +
  'Video, office, bild, text); Transformation und Bildanalyse je Artefakt (Vorlage mal Sprache; Preis je gelungenem Aufruf); Einbettung je ' +
  'ingestiertem Dokument (ein Job) — einheiten in der Antwort sagt je Schritt, was ein Stueck ist. Office und Text arbeiten ohne Modell: 0 USD, festgehalten. Ohne Stichprobe keine Schaetzung — der Teil ' +
  'steht unter ausgelassen mit Grund (ohne_stichprobe, schon_gemessen, unbekannte_art, nicht_auszaehlbar). Uebersetzung, Cover, ' +
  'Beziehungen und Ueberschneidung sind am Bestand nicht auszaehlbar und werden nicht geschaetzt. ' +
  'Die Schaetzung ist als hochgerechnet gekennzeichnet, steht in den Ansichten mit ≈ und wird NIE zu einem Messwert. Die ' +
  'Stichprobe ist plattformweit (gemessene Laeufe aller Libraries, nur Zahlen) und kurz nach Beginn der Messung klein — die ' +
  'Antwort nennt je Preis Jobs, Menge und Zahl der Libraries. Ein neuer Lauf ersetzt die hochgerechneten Eintraege des vorigen ' +
  '(erst schreiben, dann entfernen), nie gemessene. Laufende Jobs werden nie geschaetzt. Kosten in USD. Nur Owner. SCHREIBT mit ' +
  'vorschau: false.'

function zeitpunkt(name: string, wert: string | undefined): string | undefined {
  if (wert === undefined) return undefined
  if (Number.isNaN(Date.parse(wert))) throw new Error(`${name} ist kein ISO-8601-Zeitpunkt: "${wert}"`)
  return wert
}

/** Liest eine Seite der Messwerte; fehlen die Eintraege in der Antwort, ist das ein Fehler, keine leere Seite. */
function seitenLeser(library: Library, von: string | undefined, bis: string | undefined) {
  const { override } = resolveLibrarySecretaryConfig(library)
  return async (offset: number, limit: number): Promise<MesswertSeite> => {
    const daten = await leseSecretaryMesswerte({
      libraryId: library.id, from: von, to: bis, includeEntries: true, limit, offset,
      overrideBaseUrl: override.overrideBaseUrl, overrideApiKey: override.overrideApiKey,
    })
    if (!daten.entries || !daten.paging) throw new Error('Secretary metrics: Antwort ohne Eintraege, obwohl include_entries gesetzt ist')
    return { entries: daten.entries, nextOffset: daten.paging.next_offset, fehlerhaft: daten.fehlerhafteEintraege ?? [] }
  }
}

export function registerVerbrauchNachtragenTool(server: McpServer): void {
  server.registerTool(
    'verbrauch_nachtragen',
    {
      title: 'Verbrauch des Altbestands nachtragen und hochrechnen (SCHREIBT mit vorschau: false)',
      description: BESCHREIBUNG,
      inputSchema: {
        libraryId: LIBRARY_ID,
        modus: z.enum(['messwerte', 'hochrechnen']).describe('messwerte = Eintraege des Secretary als gemessen nachtragen; hochrechnen = den Rest schaetzen (danach)'),
        vorschau: z.boolean().optional().describe('Vorgabe true: rechnet und meldet alles, schreibt nichts. false = schreiben'),
        von: z.string().trim().min(1).optional().describe('Nur modus messwerte: Beginn, ISO-8601, einschliesslich'),
        bis: z.string().trim().min(1).optional().describe('Nur modus messwerte: Ende, ISO-8601, ausschliesslich'),
        begruendung: BEGRUENDUNG,
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async ({ libraryId, modus, vorschau, von, bis, begruendung }) => {
      // Nur ein ausdrueckliches false schreibt.
      const nurVorschau = vorschau !== false
      try {
        const kopf = { werkzeug: 'verbrauch_nachtragen', libraryId, akteur: mcpUserEmail(), begruendung, ...(nurVorschau ? { modus: 'vorschau' as const } : {}) }
        return await mitProtokoll(kopf, async () => {
          const userEmail = mcpUserEmail()
          await requireOwner(userEmail, libraryId)
          const library = await requireLibrary(userEmail, libraryId)
          const jetzt = new Date().toISOString()

          if (modus === 'messwerte') {
            const ergebnis = await trageMesswerteNach({
              libraryId, vorschau: nurVorschau, jetzt,
              leseSeite: seitenLeser(library, zeitpunkt('von', von), zeitpunkt('bis', bis)),
            })
            return jsonResult(messwerteAntwort({ libraryId, vorschau: nurVorschau, von, bis }, ergebnis))
          }
          if (von !== undefined || bis !== undefined) throw new Error('von/bis gelten nur fuer modus "messwerte" — die Hochrechnung zaehlt immer den ganzen Bestand')

          // Stichprobe plattformweit: aus fremden Libraries kommen nur Zahlen in die Preise.
          const alle = (await listeAlleLibraries()).map((l) => l.libraryId)
          const ergebnis = await rechneAltbestandHoch({
            libraryId, libraryKey: getCollectionNameForLibrary(library), vorschau: nurVorschau, jetzt,
            lauf: `${jetzt.slice(0, 19).replace(/[-:]/g, '')}-${randomUUID().slice(0, 8)}`,
            stichprobeLibraries: alle.includes(libraryId) ? alle : [...alle, libraryId],
          })
          return jsonResult(hochrechnungAntwort({ libraryId, vorschau: nurVorschau }, ergebnis))
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
