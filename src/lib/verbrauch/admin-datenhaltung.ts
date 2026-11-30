/**
 * @fileoverview Darstellung der Datenhaltung in der Admin-Sicht (Welle K6):
 * Anteil einer Library, Zeile des Monats, Gegenprobe. Reine Funktionen.
 *
 * Ehrlichkeitsregeln: Nur `verteilt` zeigt einen Betrag. „kein Beleg" und
 * „kein Schnappschuss" sind Zustaende, keine 0 — und nie der Wert eines
 * anderen Monats. Ein verteilter Betrag ist ein Anteil an Belegen, kein
 * Messwert; der Hinweis sagt das.
 */

import { formatAnteil, formatBytes } from '@/lib/speicher/format'
import type { DatenhaltungAnteil, DatenhaltungMonat, DatenhaltungZustand, Gegenprobe } from '@/types/admin-datenhaltung'
import { geld, zahl, type BetragText } from './admin-darstellung'

const OHNE_BETRAG: Record<Exclude<DatenhaltungZustand, 'verteilt'>, BetragText> = {
  kein_beleg: { text: 'kein Beleg', hinweis: 'für diesen Monat ist kein Beleg zur Verteilung erfasst' },
  kein_schnappschuss: { text: 'kein Schnappschuss', hinweis: 'für diesen Monat wurden die Größen nicht gemessen' },
  schnappschuss_unvollstaendig: { text: 'Schnappschuss unvollständig', hinweis: 'Sammlungen waren nicht lesbar — daraus wird nicht verteilt' },
  nicht_im_schnappschuss: { text: 'nicht gemessen', hinweis: 'die Library kam nach dem Schnappschuss dazu' },
  nichts_belegt: { text: 'nichts belegt', hinweis: 'die Library hat laut Schnappschuss keine Daten in der Datenbank' },
}

/** Anteil einer Library an den Monatskosten — Betrag oder ausdruecklicher Zustand. */
export function datenhaltungText(a: DatenhaltungAnteil): BetragText {
  if (a.zustand !== 'verteilt') return OHNE_BETRAG[a.zustand]
  if (a.betragEur === null || a.anteil === null) throw new Error('Datenhaltung „verteilt" ohne Betrag oder Anteil')
  return { text: geld(a.betragEur, 'EUR'), hinweis: `verteilt · ${formatAnteil(a.anteil)} des belegten Platzes` }
}

/** Belegter Platz laut Schnappschuss; ohne Messung „–". */
export function belegtText(a: Pick<DatenhaltungAnteil, 'belegtBytes'>): string {
  return a.belegtBytes === null ? '–' : formatBytes(a.belegtBytes)
}

/** „Server + Datenbank im November 2026, aus 3 Belegen: 128,40 €" — oder „kein Beleg". */
export function monatsBetragText(d: DatenhaltungMonat, monatName: string): string {
  if (d.betragEur === null) return `Server + Datenbank im ${monatName}: kein Beleg`
  return `Server + Datenbank im ${monatName}, aus ${d.belege === 1 ? '1 Beleg' : `${zahl(d.belege)} Belegen`}: ${geld(d.betragEur, 'EUR')}`
}

/** Kachel „Datenhaltung" der Uebersicht: was im Monat verteilt wurde, oder warum nicht. */
export function monatsKachel(d: DatenhaltungMonat): BetragText {
  if (d.betragEur === null) return OHNE_BETRAG.kein_beleg
  if (d.schnappschuss === null) return { text: geld(d.betragEur, 'EUR'), hinweis: 'nicht verteilt: für diesen Monat gibt es keinen Schnappschuss' }
  if (d.schnappschuss.unvollstaendig) return { text: geld(d.betragEur, 'EUR'), hinweis: 'nicht verteilt: der Schnappschuss ist unvollständig (Sammlungen nicht lesbar)' }
  if (d.verteiltEur === null) return { text: geld(d.betragEur, 'EUR'), hinweis: 'nicht verteilt: keine Library belegt Platz' }
  return { text: geld(d.verteiltEur, 'EUR'), hinweis: `verteilt nach belegtem Platz (${formatBytes(d.schnappschuss.summe.libraries)} in Libraries)` }
}

export interface GegenprobeText {
  belege: string
  gemessen: string
  /** null, wenn eine Seite fehlt — dann gibt es keine Differenz. */
  differenz: string | null
  hinweise: string[]
}

export function gegenprobeText(g: Gegenprobe, kostenVerfuegbar: boolean): GegenprobeText {
  const hinweise: string[] = []
  if (g.belegeEur === null) hinweise.push('Für diesen Monat ist keine Rechnung für Sprachmodelle erfasst.')
  if (!kostenVerfuegbar) hinweise.push('Kein Kurs gesetzt (VERBRAUCH_USD_EUR_KURS): Das Gemessene liegt nur in US-Dollar vor; eine Differenz gibt es nicht.')
  if (g.gemessenUntergrenze) hinweise.push('Das Gemessene ist eine Untergrenze: Für einen Teil der Aufrufe fehlt der Preis, oder nicht jede Library ist ganz gelesen.')
  hinweise.push('Hochgerechnete Einträge (≈) zählen auf der gemessenen Seite nicht mit.')
  const vorzeichen = g.differenzEur !== null && g.differenzEur > 0 ? '+' : ''
  // Gemessen ist eine Untergrenze → die Differenz ist eine Obergrenze, keine genaue Zahl.
  const grenze = g.differenzHoechstens ? 'höchstens ' : ''
  return {
    belege: g.belegeEur === null ? 'kein Beleg' : `${geld(g.belegeEur, 'EUR')} (${g.belege === 1 ? '1 Beleg' : `${zahl(g.belege)} Belege`})`,
    gemessen: g.gemessenEur === null ? 'ohne Betrag' : `${g.gemessenUntergrenze ? '≥ ' : ''}${geld(g.gemessenEur, 'EUR')}`,
    differenz: g.differenzEur === null ? null : `${grenze}${vorzeichen}${geld(g.differenzEur, 'EUR')}`,
    hinweise,
  }
}
