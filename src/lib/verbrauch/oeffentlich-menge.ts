/**
 * @fileoverview Spalte „Menge" im Reiter „Aufbauen im Einzelnen": gemessene
 * und hochgerechnete Mengen eines Schritts in Alltagseinheiten (Welle K5,
 * Nachtrag 2.102.0). Reine Funktionen, Nachbar von `oeffentlich-format.ts`.
 *
 * Stueckzahl — es wird nur addiert, was dieselbe Einheit hat:
 * - Gemessen zaehlen QUELLDATEIEN (`quellen`), nie Laeufe: Eine zweimal
 *   erschlossene Datei ist ein Dokument. Laeufe ohne Quell-Kennung
 *   (nachgetragene aeltere Messwerte) zaehlen nicht — ihre Dokumente stehen im
 *   Bestand und damit schon in der Hochrechnung. Ein Schritt, der NUR solche
 *   Laeufe hat, nennt keine Stueckzahl.
 * - Lesen und Vorbereiten fuer die Suche: gemessene Quelldateien und
 *   hochgerechnete Dokumente sind dasselbe und stehen als EINE Zahl
 *   „Dokumente" da (eine gemessene Quelle wird nicht noch einmal geschaetzt).
 * - Transformation und Bildanalyse: Hochgerechnet werden Artefakte (eines je
 *   Vorlage und Sprache), gemessen sind Quelldateien — verschiedene Einheiten.
 *   Sie stehen deshalb getrennt und benannt da: „Dokumente gemessen: N" und
 *   „Aufbereitungen geschätzt: M" bzw. „… Bildbeschreibungen", nie als Summe.
 * - Andere Schritte werden nie hochgerechnet und nennen keine Stueckzahl.
 *
 * Seiten und Aufnahmezeit: gemessen plus hochgerechnet, dieselbe Einheit.
 * Textmenge: gemessen in Tokens, hochgerechnet in Zeichen — zwei Angaben, nie
 * ineinander umgerechnet, beide gerundet.
 *
 * Die Zeile „Zusammen" nennt nur, was ueber die Schritte hinweg dasselbe
 * meint: die Zahl der gelesenen Dokumente, ihre Seiten und ihre Aufnahmezeit.
 */

import type { VerbrauchSchritt } from './erschliessung-typen'
import type { AufbauenAntwort, AufbauenSchritt } from './oeffentlich-aufbauen'
import { mengeTeile, type MengeArt, type MengeTeil } from './oeffentlich-format'

/** Schritte, in denen ein gemessenes und ein hochgerechnetes Stueck dasselbe ist: ein Dokument. */
const JE_DOKUMENT: ReadonlySet<VerbrauchSchritt> = new Set<VerbrauchSchritt>(['extraktion', 'einbettung'])
/** Schritte, deren Hochrechnung Artefakte zaehlt — mit dem Wort dafuer. */
const ARTEFAKT_ART: Partial<Record<VerbrauchSchritt, MengeArt>> = { transformation: 'aufbereitungen', bildanalyse: 'bilder' }

/** Textumfang in Zeichen, gerundet auf Tausend bzw. Millionen. */
function zeichenTeil(zeichen: number): MengeTeil[] {
  if (zeichen <= 0) return []
  const tausend = Math.round(zeichen / 1000)
  if (zeichen < 1000) return [{ art: 'zeichenWenig', anzahl: 0 }]
  if (tausend < 1000) return [{ art: 'zeichenTausend', anzahl: tausend }]
  return [{ art: 'zeichenMillionen', anzahl: Math.round(zeichen / 100000) / 10 }]
}

type Mengen = Pick<AufbauenSchritt, 'quellen' | 'seiten' | 'sekunden' | 'tokens' | 'hochgerechnetDokumente' | 'hochgerechnetMenge'>

function stueckTeile(schritt: VerbrauchSchritt, s: Mengen): MengeTeil[] {
  if (JE_DOKUMENT.has(schritt)) {
    const dokumente = s.quellen + s.hochgerechnetDokumente
    return dokumente > 0 ? [{ art: 'dokumente', anzahl: dokumente }] : []
  }
  const artefaktArt = ARTEFAKT_ART[schritt]
  if (artefaktArt === undefined) return []
  return [
    ...(s.quellen > 0 ? [{ art: 'quellenGemessen' as const, anzahl: s.quellen }] : []),
    ...(s.hochgerechnetDokumente > 0 ? [{ art: artefaktArt, anzahl: s.hochgerechnetDokumente }] : []),
  ]
}

/** Mengen eines Schritts: Stueckzahl, dann Seiten, Aufnahmezeit und Textmenge. */
export function schrittMenge(schritt: VerbrauchSchritt, s: Mengen): MengeTeil[] {
  return [
    ...stueckTeile(schritt, s),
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
  return [
    ...(lesen === undefined ? [] : stueckTeile('extraktion', lesen)),
    ...mengeTeile({ seiten: a.gesamt.seiten + a.gesamt.hochgerechnetMenge.seiten, sekunden: a.gesamt.sekunden + a.gesamt.hochgerechnetMenge.sekunden, tokens: 0 }),
  ]
}
