/**
 * @fileoverview MCP-Werkzeug `erschliessung_verbrauch_lesen` (Welle K4, liest nur).
 *
 * @description
 * Liest, was KnowledgeScout selbst je Job und Schritt als Verbrauch der
 * Erschliessung gespeichert hat (`erschliessung_verbrauch__<libraryId>`).
 * Gegenstueck zu `verbrauch_messwerte_lesen`, das dieselben Laeufe aus dem
 * Secretary liest: `secretaryProzessId` ist in beiden dieselbe Kennung.
 *
 * Hier wird nichts geschaetzt: Ein Aufruf ohne Block des Secretary steht als
 * „ohne Angabe" da, ein Betrag mit fehlenden Preisen als Untergrenze.
 * Hochgerechnete Eintraege des Altbestands (Welle K5) werden mit ihrem Block
 * `hochrechnung` gezeigt und getrennt summiert.
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { isModeratorOrOwner } from '@/lib/repositories/library-members-repo'
import { leseErschliessungVerbrauch, leseErschliessungVerbrauchFuerAuswertung } from '@/lib/repositories/erschliessung-verbrauch-repo'
import { erschliessungAuswerten } from '@/lib/verbrauch/erschliessung-auswerten'
import { energieGesamt, postenEnergieWh } from '@/lib/verbrauch/energie'
import { summiereAufrufe } from '@/lib/verbrauch/erschliessung-typen'
import { rundeUsd } from '@/lib/verbrauch/hochrechnung-typen'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail } from './tool-shared'

const HOECHSTENS = 500

export function registerVerbrauchGespeichertTool(server: McpServer): void {
  server.registerTool(
    'erschliessung_verbrauch_lesen',
    {
      title: 'Gespeicherter Verbrauch der Erschliessung je Job und Schritt (liest nur)',
      description:
        'Liest, was KnowledgeScout als Verbrauch der Erschliessung gespeichert hat: ein Eintrag je Job und Schritt ' +
        '(extraktion, transformation, uebersetzung, einbettung, bildanalyse, cover, beziehungen, ueberschneidung; ' +
        'nicht_zugeordnet = Aufruf ohne Schritt) mit summe (aufrufe, ohneAngabe, tokens, seiten, sekunden, kostenUsd, ' +
        'kostenStatus, modelle, energieWh) und den einzelnen aufrufen. kostenStatus: bekannt | untergrenze = ein Teil ohne Preis ' +
        'oder ohne Angabe, kostenUsd ist eine Untergrenze | unbekannt = kein Preis, kostenUsd ist null | aus_speicher | ' +
        'kostenlos = der Weg arbeitet ohne Modell. ohneAngabe zaehlt Aufrufe, zu denen der Secretary keinen Verbrauch ' +
        'gemeldet hat (aelterer Secretary) — dort steht keine Zahl. herkunft je Eintrag: gemessen | hochgerechnet. ' +
        'Hochgerechnete Eintraege (Altbestand, aus verbrauch_nachtragen) haben keine aufrufe, sondern den Block ' +
        'hochrechnung (lauf, datum, art, einheit, menge, dokumente, preisJeEinheitUsd, kostenUsd, ohneModell, stichprobe; ' +
        'seit 2.102.0 bei Transformation und Einbettung auch einheit "zeichen" und rueckfall, bei Transformation und ' +
        'Bildanalyse modell — null = am Bestand nicht vermerkt — und preisJeModell; abgezogenDokumente nur mit ohneQuelleAbziehen; ' +
        'seit 2.107.0 mengeAus: "transkriptlaenge" an Aufnahmen, deren Sekunden aus der Laenge des Transkripts geschaetzt sind). ' +
        'summe zaehlt NUR Gemessenes UND nur die gezeigten eintraege (Filter, Obergrenze). summen gilt dagegen immer ' +
        'fuer die GANZE Library, unabhaengig von jobId/von/bis (summen.bereich: ganze_library): gemessenUsd, ' +
        'hochgerechnetUsd, zusammenUngefaehrUsd (eine Schaetzung, sobald Hochgerechnetes ueber 0 dabei ist; null, wenn der ' +
        'gemessene Teil keinen Preis hat), gemessenAnteil (null, wenn der gemessene Betrag unbekannt ist; mit ' +
        'gemessenAnteilMindestens eine Untergrenze), hochrechnungVom, unvollstaendig. Die beiden werden nie zu einer Zahl ' +
        'ohne Kennzeichnung verrechnet. ENERGIE (seit 2.103.0, Wattstunden, OBERE GRENZE, kein Messwert): 0,4 Wh je 1.000 Tokens ' +
        '(Epoch AI), als Annahme 1,2 Wh je Seite Texterkennung und je Minute Transkription; Aufrufe aus dem Speicher und Wege ohne ' +
        'Modell 0; Aufrufe ohne Angabe haben keine Energie. summe.energieWh gilt fuer das Fenster; summen nennt gemessenEnergieWh, ' +
        'hochgerechnetEnergieWh (null = keine Hochrechnung oder ihre Energie ist unbekannt), zusammenUngefaehrEnergieWh und ' +
        'energieUnvollstaendig (true = Aufrufe ohne Angabe, Posten einer aelteren Hochrechnung ohne Energie oder abgeschnitten: ' +
        'die Zahlen sind Untergrenzen). hochrechnung.energieWh je Posten: null = unbekannt (aelterer Lauf je Zeichen, Dokument ' +
        'oder Artefakt; neu hochrechnen). Speichern ist nicht enthalten. hinweise sagt, wenn nach der Hochrechnung neue Messwerte dazukamen (veraltet). Gemessen wird seit Welle K4; aeltere Laeufe traegt verbrauch_nachtragen (modus messwerte) nach. ' +
        'secretaryProzessId je Aufruf ist dieselbe Kennung wie dort. Filter: jobId, von/bis. Hoechstens ' +
        `${HOECHSTENS} Eintraege, neueste zuerst; abgeschnitten: true nennt, wenn es mehr gibt. Nur Kennungen und ` +
        'Zahlen. Owner/Moderator. Liest nur.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        jobId: z.string().trim().min(1).optional().describe('Nur dieser Job (jobId aus quelle_erschliessen, transformation_starten oder job_liste)'),
        von: z.string().trim().min(1).optional().describe('Beginn, ISO-8601, einschliesslich'),
        bis: z.string().trim().min(1).optional().describe('Ende, ISO-8601, ausschliesslich'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ libraryId, jobId, von, bis }) => {
      try {
        if (!(await isModeratorOrOwner(libraryId, mcpUserEmail()))) {
          throw new Error(`Nur Owner oder Moderator der Library ${libraryId} duerfen den Verbrauch lesen`)
        }
        for (const [name, wert] of [['von', von], ['bis', bis]] as const) {
          if (wert !== undefined && Number.isNaN(Date.parse(wert))) throw new Error(`${name} ist kein ISO-8601-Zeitpunkt: "${wert}"`)
        }
        // Gespeichert ist die Zeit als ISO-String in UTC; der Filter muss dieselbe Form haben.
        const iso = (wert: string | undefined) => (wert === undefined ? undefined : new Date(wert).toISOString())
        const gelesen = await leseErschliessungVerbrauch(libraryId, { jobId, von: iso(von), bis: iso(bis) }, HOECHSTENS + 1)
        const eintraege = gelesen.slice(0, HOECHSTENS)
        const gemessen = eintraege.filter((e) => e.herkunft === 'gemessen')
        // Summen aus der GANZEN Library, nicht aus dem Fenster: Eine Schaetzung fehlt so nie, weil sie hinter Eintrag 500 laege.
        const ganz = await leseErschliessungVerbrauchFuerAuswertung(libraryId)
        const auswertung = erschliessungAuswerten(ganz.eintraege)
        const a = auswertung.gesamt
        const energie = energieGesamt(a, ganz.abgeschnitten)
        const gefiltert = jobId !== undefined || von !== undefined || bis !== undefined
        const hinweise: string[] = []
        if (gefiltert) hinweise.push('summen gilt fuer die ganze Library; eintraege und summe sind das gefilterte Fenster.')
        if (auswertung.hochrechnungVom !== null && auswertung.gemessenZuletzt !== null && auswertung.gemessenZuletzt > auswertung.hochrechnungVom) {
          hinweise.push('Nach der Hochrechnung sind neue Messwerte dazugekommen: Die Schaetzung ist veraltet. verbrauch_nachtragen mit modus "hochrechnen" neu fahren.')
        }
        return jsonResult({
          libraryId,
          waehrung: 'USD',
          summe: summiereAufrufe(gemessen.flatMap((e) => e.aufrufe)),
          summen: {
            bereich: 'ganze_library',
            gemessenUsd: a.kostenUsd,
            gemessenKostenStatus: a.kostenStatus,
            hochgerechnetUsd: a.hochgerechnetUsd,
            hochgerechnetDokumente: a.hochgerechnetDokumente,
            // Ein gemessener Teil ohne Preis wird nicht als 0 addiert: dann gibt es keine gemeinsame Zahl.
            zusammenUngefaehrUsd: a.hochgerechnetUsd === null || a.kostenStatus === 'unbekannt' ? null : rundeUsd((a.kostenUsd ?? 0) + a.hochgerechnetUsd),
            gemessenAnteil: a.gemessenAnteil,
            gemessenAnteilMindestens: a.gemessenAnteilMindestens,
            hochrechnungVom: auswertung.hochrechnungVom,
            unvollstaendig: ganz.abgeschnitten,
            gemessenEnergieWh: a.energieWh,
            hochgerechnetEnergieWh: a.hochgerechnetEnergieWh,
            zusammenUngefaehrEnergieWh: energie.wh,
            energieUnvollstaendig: energie.mindestens,
          },
          hinweise,
          eintraege: eintraege.map((e) => ({
            jobId: e.jobId, schritt: e.schritt, quelldatei: e.sourceItemId, herkunft: e.herkunft, zeit: e.zeit,
            ...(e.herkunft === 'hochgerechnet'
              ? { hochrechnung: e.hochrechnung ? { ...e.hochrechnung, energieWh: postenEnergieWh(e.hochrechnung) } : null }
              : { summe: summiereAufrufe(e.aufrufe), aufrufe: e.aufrufe.map(({ prozessId, ...rest }) => ({ secretaryProzessId: prozessId, ...rest })) }),
          })),
          abgeschnitten: gelesen.length > HOECHSTENS,
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
