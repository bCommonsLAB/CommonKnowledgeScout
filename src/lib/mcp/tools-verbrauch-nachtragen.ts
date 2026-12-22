/**
 * @fileoverview MCP-Werkzeug `verbrauch_nachtragen` (Welle K5, schreibt).
 *
 * @description
 * Drei Modi fuer den Altbestand einer Library:
 * - `messwerte`: alle Eintraege des Secretary (`GET /api/metrics`) als
 *   `gemessen` nachtragen, soweit sie eine Job-Kennung tragen;
 * - `hochrechnen`: was ohne Messwert erschlossen wurde, aus gemessenen Laeufen
 *   gleicher Art schaetzen und als `hochgerechnet` ablegen;
 * - `ocr_preis`: gespeicherte OCR-Betraege vom alten auf den richtigen Seitenpreis umrechnen.
 *
 * `vorschau` ist die Vorgabe: Sie rechnet alles und schreibt nichts. Nur der
 * Owner; jede Ausfuehrung steht mit Begruendung im Aktions-Protokoll.
 *
 * @module mcp
 */

import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { listeLibraryKennungen } from '@/lib/admin/alle-libraries'
import { resolveLibrarySecretaryConfig } from '@/lib/external-jobs/secretary-url'
import { getCollectionNameForLibrary } from '@/lib/repositories/vector-repo'
import { leseSecretaryMesswerte } from '@/lib/secretary/metrics'
import { rechneAltbestandHoch } from '@/lib/verbrauch/hochrechnung-lauf'
import { korrigiereOcrPreise } from '@/lib/verbrauch/ocr-preis-korrektur'
import { trageMesswerteNach, type MesswertSeite } from '@/lib/verbrauch/nachtrag-messwerte-lauf'
import type { Library } from '@/types/library'
import { hochrechnungAntwort, messwerteAntwort, ocrPreisAntwort } from './verbrauch-nachtrag-antwort'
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
  'wo das Artefakt da ist UND es fuer Quelle und Schritt keinen gemessenen Eintrag gibt. Extraktion: je Seite bzw. Sekunde, wenn die ' +
  'Menge an der Quelle gespeichert ist, sonst je Dokument (ein Job), getrennt nach Art (pdf, aufnahme = Audio und Video, office, bild, ' +
  'text). AUFNAHME OHNE GESPEICHERTE DAUER (seit 2.107.0): Die Dauer steht nur selten am Transkript (bestand.mitDauer). Fehlt sie, wird ' +
  'sie aus der LAENGE DES TRANSKRIPTS geschaetzt — Zeichen mal sekundenJeZeichen (Summe Sekunden durch Summe Zeichen ueber gemessene ' +
  'Transkriptionen mit Quell-Kennung und zaehlbarem Transkript am Twin, je Quelle ein Lauf, mindestens 3) — und mit dem Preis je Sekunde ' +
  'gerechnet: eigener Posten mit einheit "sekunden" und mengeAus: "transkriptlaenge", gezaehlt in bestand.dauerAusTranskript. Das ist das ' +
  'Sprechtempo der Stichprobe; Pausen und Musik fehlen im Transkript, die echte Dauer liegt dann hoeher. Geht das nicht, bleibt es beim ' +
  'Preis je Dokument, und der Posten nennt den Grund in rueckfall (ohne_sekundenpreis, ohne_dauerverhaeltnis, stichprobe_zu_klein, ' +
  'umfang_unbekannt, transkript_alter_aufbau, eingang_nicht_transkript). Transformation und Einbettung: je ZEICHEN (einheit "zeichen"), weil ein langes Dokument ein Mehrfaches eines kurzen kostet — ' +
  'Transformation: Zeichen des Transkripts der Quelle je Artefakt (Vorlage mal Sprache); Einbettung: Zeichen der Chunks des Dokuments im ' +
  'Index. Der Preis je Zeichen ist Summe der Kosten durch Summe der Zeichen ueber gemessene Jobs mit bekannter Quelle. Ist der Umfang ' +
  'nicht zaehlbar oder beruht der Preis auf weniger als 3 Jobs, gilt AUSDRUECKLICH der Preis je Stueck (Artefakt bzw. Dokument); der ' +
  'Posten nennt den Grund in rueckfall (umfang_unbekannt, eingang_nicht_transkript = Text-/Markdown-Quelle oder Sammeldatei, deren ' +
  'Eingang nicht das Transkript ist — solche Jobs zaehlen auch nicht im Preis je Zeichen; transkript_alter_aufbau; umfang_zeitlimit = ' +
  'die Zaehlung der Chunks lief ueber 60 s; ohne_umfangspreis; stichprobe_zu_klein). Bildanalyse je Artefakt. Modell: ' +
  'Eine Transformation, deren Frontmatter llm_model traegt (seit 2.102.0 gestempelt), bekommt den Preis ihres Modells, wenn mindestens ' +
  '3 Jobs dieses Modells gemessen sind (preisJeModell: true); sonst und fuer allen aelteren Bestand gilt der Preis ueber alle Modelle — ' +
  'modell: null heisst „Modell nicht vermerkt", nie das heute eingestellte Modell der Library. einheiten in der Antwort sagt je Schritt, ' +
  'was gezaehlt wird; preiseNichtBenutzt nennt gebildete Preise mit zu kleiner Stichprobe. Office und Text arbeiten ohne Modell: 0 USD, ' +
  'festgehalten. Ohne Stichprobe keine Schaetzung — der Teil steht unter ausgelassen mit Grund (ohne_stichprobe, schon_gemessen, ' +
  'unbekannte_art, nicht_auszaehlbar). Uebersetzung, Cover, Beziehungen und Ueberschneidung sind am Bestand nicht auszaehlbar und werden ' +
  'nicht geschaetzt. ' +
  'ohneQuelleAbziehen (Vorgabe false): Nachgetragene aeltere Messwerte tragen keine Quelle; ihre Dokumente koennen zusaetzlich geschaetzt ' +
  'sein (gemessenOhneQuelle). Mit true wird je Schritt die Zahl dieser Jobs von der Zahl der zu schaetzenden Stuecke abgezogen (nie unter ' +
  '0), nach Stueckzahl auf die Posten verteilt; bei Seiten, Sekunden und Zeichen sinkt die Menge im selben Verhaeltnis (Durchschnitt je ' +
  'Stueck). abgezogen nennt je Schritt, was abgezogen wurde. ' +
  'ENERGIE (seit 2.103.0): Jeder Posten nennt energieWh und energieWhJeEinheit, die Antwort schaetzungEnergieWh — Wattstunden als ' +
  'OBERE GRENZE, kein Messwert. Seiten: 1,2 Wh je Seite; Sekunden: 1,2 Wh je Minute (beides Annahme: wie 3.000 Tokens); Zeichen, ' +
  'Dokumente und Artefakte: Energie je Einheit aus DERSELBEN Stichprobe wie der Preis (0,4 Wh je 1.000 Tokens der gemessenen Zeilen, ' +
  'Seiten und Minuten wie oben; preise[].energieWhJeEinheit). Wege ohne Modell: 0 Wh. Gespeichert am Block hochrechnung (energieWh). ' +
  'Die Schaetzung ist als hochgerechnet gekennzeichnet, steht in den Ansichten mit ≈ und wird NIE zu einem Messwert. Die ' +
  'Stichprobe ist plattformweit (gemessene Laeufe aller Libraries, nur Zahlen — Kosten, Mengen, Textlaengen; nie Text) und kurz nach ' +
  'Beginn der Messung klein — die Antwort nennt je Preis Jobs, Menge und Zahl der Libraries. Ein neuer Lauf ersetzt die hochgerechneten ' +
  'Eintraege des vorigen (erst schreiben, dann entfernen), nie gemessene. Laufende Jobs werden nie geschaetzt. Kosten in USD. Nur Owner. ' +
  'modus "ocr_preis" (seit 2.142.0): Der Secretary rechnete Mistral-OCR bis Dezember 2026 mit 0,001 USD je Seite, Mistral berechnet ' +
  '0,004 USD (0,0034 EUR beim Kurs 0,85). Rechnet die GEMESSENEN OCR-Betraege der Library um: korrigiert, seiten, vorherUsd, nachherUsd. ' +
  'Nur was genau dem alten Preis entspricht; ein zweiter Lauf aendert nichts, anderes steht unter abweichend. Danach ist eine ' +
  'Hochrechnung veraltet: erst ALLE Libraries korrigieren (die Stichprobe ist plattformweit), dann "hochrechnen". ' +
  'SCHREIBT mit vorschau: false.'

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
        modus: z.enum(['messwerte', 'hochrechnen', 'ocr_preis']).describe('messwerte = Eintraege des Secretary als gemessen nachtragen; hochrechnen = den Rest schaetzen (danach); ocr_preis = gespeicherte OCR-Betraege auf den richtigen Seitenpreis umrechnen'),
        vorschau: z.boolean().optional().describe('Vorgabe true: rechnet und meldet alles, schreibt nichts. false = schreiben'),
        von: z.string().trim().min(1).optional().describe('Nur modus messwerte: Beginn, ISO-8601, einschliesslich'),
        bis: z.string().trim().min(1).optional().describe('Nur modus messwerte: Ende, ISO-8601, ausschliesslich'),
        ohneQuelleAbziehen: z.boolean().optional().describe('Nur modus hochrechnen. Vorgabe false: nichts abziehen. true = gemessene Jobs ohne Quell-Kennung je Schritt von der Zahl der zu schaetzenden Stuecke abziehen'),
        begruendung: BEGRUENDUNG,
      },
    },
    async ({ libraryId, modus, vorschau, von, bis, ohneQuelleAbziehen, begruendung }) => {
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
            if (ohneQuelleAbziehen !== undefined) throw new Error('ohneQuelleAbziehen gilt nur fuer modus "hochrechnen"')
            const ergebnis = await trageMesswerteNach({
              libraryId, vorschau: nurVorschau, jetzt,
              leseSeite: seitenLeser(library, zeitpunkt('von', von), zeitpunkt('bis', bis)),
            })
            return jsonResult(messwerteAntwort({ libraryId, vorschau: nurVorschau, von, bis }, ergebnis))
          }
          if (von !== undefined || bis !== undefined) throw new Error('von/bis gelten nur fuer modus "messwerte" — die anderen Modi nehmen immer den ganzen Bestand')
          if (modus === 'ocr_preis') {
            if (ohneQuelleAbziehen !== undefined) throw new Error('ohneQuelleAbziehen gilt nur fuer modus "hochrechnen"')
            return jsonResult(ocrPreisAntwort({ libraryId, vorschau: nurVorschau }, await korrigiereOcrPreise({ libraryId, vorschau: nurVorschau, jetzt })))
          }

          // Stichprobe plattformweit: aus fremden Libraries kommen nur Zahlen (Kosten, Mengen, Textlaengen) in die Preise.
          const alle = await listeLibraryKennungen()
          const kennungen = alle.map((l) => l.libraryId)
          const ergebnis = await rechneAltbestandHoch({
            libraryId, libraryKey: getCollectionNameForLibrary(library), vorschau: nurVorschau, jetzt,
            lauf: `${jetzt.slice(0, 19).replace(/[-:]/g, '')}-${randomUUID().slice(0, 8)}`,
            stichprobeLibraries: kennungen.includes(libraryId) ? kennungen : [...kennungen, libraryId],
            indexSammlungen: Object.fromEntries(alle.map((l) => [l.libraryId, l.vektorSammlung])),
            // Nur ein ausdrueckliches true zieht ab.
            ohneQuelleAbziehen: ohneQuelleAbziehen === true,
          })
          return jsonResult(hochrechnungAntwort({ libraryId, vorschau: nurVorschau }, ergebnis))
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
