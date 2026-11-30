/**
 * @fileoverview Spalte „Menge" im Reiter „Aufbauen im Einzelnen": gemessene
 * und hochgerechnete Mengen eines Schritts in Alltagseinheiten (Welle K5,
 * Nachtrag 2.102.0). Reine Funktionen, Nachbar von `oeffentlich-format.ts`.
 *
 * Vorher standen nur gemessene Mengen da; eine vollstaendig hochgerechnete
 * Library zeigte in jeder Zeile „–", obwohl der Betrag aus gezaehlten
 * Dokumenten stammt. Jetzt:
 * - Stueckzahl: gemessene Jobs plus hochgerechnete Stueck — „Dokumente" beim
 *   Lesen und Vorbereiten fuer die Suche, „Aufbereitungen" bei der
 *   Transformation (eine je Vorlage und Sprache), „Bilder" bei der Bildanalyse.
 *   Andere Schritte werden nie hochgerechnet und nennen keine Stueckzahl.
 * - Seiten und Aufnahmezeit: gemessen plus hochgerechnet, dieselbe Einheit.
 * - Textmenge: gemessen in Tokens, hochgerechnet in Zeichen — zwei Angaben,
 *   nie ineinander umgerechnet, beide gerundet.
 *
 * Die Zeile „Zusammen" nennt nur, was ueber die Schritte hinweg dasselbe
 * meint: die Zahl der gelesenen Dokumente, ihre Seiten und ihre Aufnahmezeit.
 * Textmengen verschiedener Schritte werden dort nicht addiert.
 */

import type { VerbrauchSchritt } from './erschliessung-typen'
import type { AufbauenAntwort, AufbauenSchritt } from './oeffentlich-aufbauen'
import { mengeTeile, type MengeArt, type MengeTeil } from './oeffentlich-format'

/** Was ein Stueck des Schritts im Alltag ist; ein Schritt ohne Eintrag nennt keine Stueckzahl. */
const STUECK_ART: Partial<Record<VerbrauchSchritt, MengeArt>> = {
  extraktion: 'dokumente',
  einbettung: 'dokumente',
  transformation: 'aufbereitungen',
  bildanalyse: 'bilder',
}

/** Textumfang in Zeichen, gerundet auf Tausend bzw. Millionen. */
function zeichenTeil(zeichen: number): MengeTeil[] {
  if (zeichen <= 0) return []
  const tausend = Math.round(zeichen / 1000)
  if (zeichen < 1000) return [{ art: 'zeichenWenig', anzahl: 0 }]
  if (tausend < 1000) return [{ art: 'zeichenTausend', anzahl: tausend }]
  return [{ art: 'zeichenMillionen', anzahl: Math.round(zeichen / 100000) / 10 }]
}

type Mengen = Pick<AufbauenSchritt, 'jobs' | 'seiten' | 'sekunden' | 'tokens' | 'hochgerechnetDokumente' | 'hochgerechnetMenge'>

/** Mengen eines Schritts: Stueckzahl, dann Seiten, Aufnahmezeit und Textmenge — gemessen und hochgerechnet zusammen. */
export function schrittMenge(schritt: VerbrauchSchritt, s: Mengen): MengeTeil[] {
  const stueckArt = STUECK_ART[schritt]
  const stueck = s.jobs + s.hochgerechnetDokumente
  return [
    ...(stueckArt !== undefined && stueck > 0 ? [{ art: stueckArt, anzahl: stueck }] : []),
    ...mengeTeile({ seiten: s.seiten + s.hochgerechnetMenge.seiten, sekunden: s.sekunden + s.hochgerechnetMenge.sekunden, tokens: s.tokens }),
    ...zeichenTeil(s.hochgerechnetMenge.zeichen),
  ]
}

/**
 * Zeile „Zusammen": gelesene Dokumente (Schritt Extraktion), Seiten und
 * Aufnahmezeit ueber alle Schritte. Leer, wenn nichts davon da ist — die
 * Seite laesst die Zelle dann leer, ohne Strich.
 */
export function gesamtMenge(a: Pick<AufbauenAntwort, 'gesamt' | 'schritte'>): MengeTeil[] {
  const lesen = a.schritte.find((s) => s.schritt === 'extraktion')
  const dokumente = lesen === undefined ? 0 : lesen.jobs + lesen.hochgerechnetDokumente
  return [
    ...(dokumente > 0 ? [{ art: 'dokumente' as const, anzahl: dokumente }] : []),
    ...mengeTeile({ seiten: a.gesamt.seiten + a.gesamt.hochgerechnetMenge.seiten, sekunden: a.gesamt.sekunden + a.gesamt.hochgerechnetMenge.sekunden, tokens: 0 }),
  ]
}
