/**
 * @fileoverview Darstellung der oeffentlichen Verbrauchsseite (Welle K7):
 * Reiter, gerundete Betraege, Mengen in Alltagseinheiten, Balkenbreiten.
 * Reine Funktionen ohne React und ohne Texte — die Komponenten uebersetzen.
 *
 * Ehrlichkeitsregeln: Eine Untergrenze wird ABGERUNDET („mindestens X" bleibt
 * wahr), ein fehlender Preis ist nie 0, und was abgeschnitten gelesen wurde,
 * ist ebenfalls nur eine Untergrenze.
 */

import type { VerbrauchKostenStatus } from './erschliessung-typen'
import type { VerbrauchSummen } from './rechnen'

export const VERBRAUCH_REITER = ['ueberblick', 'fragen', 'aufbauen'] as const
export type VerbrauchReiter = (typeof VERBRAUCH_REITER)[number]

/**
 * Welcher Reiter gilt: der aus der Adresse; fehlt er, fuehren aeltere Links
 * mit `sicht` oder `monat` weiter zu den Fragen, alles andere zum Ueberblick.
 */
export function reiterWaehlen(ansicht: VerbrauchReiter | null, hatFragenParameter: boolean): VerbrauchReiter {
  if (ansicht !== null) return ansicht
  return hatFragenParameter ? 'fragen' : 'ueberblick'
}

export type KostenArt = 'betrag' | 'unterCent' | 'unvollstaendig' | 'kostenlos' | 'ohnePreis' | 'keinKurs' | 'leer'

export interface KostenAnzeige {
  art: KostenArt
  /** Gerundeter Betrag; nur bei `betrag`. */
  eur: number | null
  /** Nachkommastellen der Anzeige: ab 10 Euro ganze Euro, darunter Cent. */
  stellen: 0 | 2
  /** true = Untergrenze („mindestens"). */
  mindestens: boolean
  /** Nur gesetzt, wenn der Betrag eine Hochrechnung enthaelt: Anzeige mit „≈". */
  etwa?: true
}

function anzeige(art: KostenArt, mindestens = false): KostenAnzeige {
  return { art, eur: null, stellen: 2, mindestens }
}

/**
 * Betrag und Status → was die Seite zeigt. `unvollstaendig` = die Messwerte
 * wurden abgeschnitten gelesen; dann ist auch ein „bekannter" Betrag nur eine
 * Untergrenze.
 */
export function kostenAnzeige(kostenEur: number | null, status: VerbrauchKostenStatus | null, unvollstaendig = false): KostenAnzeige {
  switch (status) {
    case null:
      return anzeige('leer')
    case 'unbekannt':
      return anzeige('ohnePreis')
    case 'kostenlos':
    case 'aus_speicher':
      // Aus dem Speicher beantwortet heisst: keine neuen Kosten — fuer Besucher dasselbe wie kostenlos.
      return unvollstaendig ? anzeige('unvollstaendig', true) : anzeige('kostenlos')
    case 'bekannt':
    case 'untergrenze': {
      if (kostenEur === null) return anzeige('keinKurs')
      const mindestens = status === 'untergrenze' || unvollstaendig
      const stellen = kostenEur >= 10 ? 0 : 2
      const faktor = stellen === 0 ? 1 : 100
      const eur = (mindestens ? Math.floor(kostenEur * faktor + 1e-9) : Math.round(kostenEur * faktor)) / faktor
      if (eur === 0 && mindestens) return anzeige('unvollstaendig', true)
      if (eur === 0 && kostenEur > 0) return anzeige('unterCent')
      return { art: 'betrag', eur, stellen, mindestens }
    }
    default: {
      const unerwartet: never = status
      throw new Error(`Unbekannter Kostenstatus: "${String(unerwartet)}"`)
    }
  }
}

/**
 * Wie `kostenAnzeige`, aber mit dem hochgerechneten Teil (Welle K5): Gibt es
 * eine Hochrechnung, ist der gezeigte Betrag gemessen PLUS hochgerechnet und
 * traegt `etwa` — er steht mit „≈" da, nie als gemessene Zahl. Ein gemessener
 * Teil ohne Preis zaehlt dabei nicht mit; die Zeile bleibt eine Schaetzung.
 */
export function kostenAnzeigeMitSchaetzung(
  a: { kostenEur: number | null; kostenStatus: VerbrauchKostenStatus | null; hochgerechnetEur: number | null },
  unvollstaendig = false,
): KostenAnzeige {
  const gemessen = kostenAnzeige(a.kostenEur, a.kostenStatus, unvollstaendig)
  if (a.hochgerechnetEur === null) return gemessen
  if (gemessen.art === 'keinKurs') return gemessen
  const betrag = (a.kostenStatus === 'bekannt' || a.kostenStatus === 'untergrenze' ? a.kostenEur ?? 0 : 0) + a.hochgerechnetEur
  if (betrag === 0) return gemessen
  const stellen = betrag >= 10 ? 0 : 2
  const faktor = stellen === 0 ? 1 : 100
  const eur = Math.round(betrag * faktor) / faktor
  if (eur === 0) return { art: 'unterCent', eur: null, stellen: 2, mindestens: false, etwa: true }
  return { art: 'betrag', eur, stellen, mindestens: false, etwa: true }
}

/** Gemessener Anteil als ganze Prozentzahl; null, wenn kein Betrag bekannt ist. */
export function anteilProzent(anteil: number | null): number | null {
  return anteil === null ? null : Math.round(anteil * 100)
}

/** Kostenstatus der Fragen eines Monats, in der Sprache der Erschliessung. */
export function fragenKostenStatus(s: Pick<VerbrauchSummen, 'fragen' | 'neuBerechnet' | 'ohnePreis'>): VerbrauchKostenStatus | null {
  if (s.fragen === 0) return null
  if (s.neuBerechnet === 0) return 'aus_speicher'
  if (s.ohnePreis >= s.neuBerechnet) return 'unbekannt'
  return s.ohnePreis > 0 ? 'untergrenze' : 'bekannt'
}

export type MengeArt = 'seiten' | 'unterMinute' | 'minuten' | 'stunden' | 'textWenig' | 'textTausend' | 'textMillionen'

export interface MengeTeil {
  art: MengeArt
  /** Gerundete Zahl in der Einheit; 0 bei `unterMinute` und `textWenig`. */
  anzahl: number
}

/**
 * Mengen eines Schritts in Alltagseinheiten: Seiten, Minuten bzw. Stunden
 * Aufnahme, Textmenge in gerundeten Tausend bzw. Millionen Tokens.
 */
export function mengeTeile(m: { seiten: number; sekunden: number; tokens: number }): MengeTeil[] {
  const teile: MengeTeil[] = []
  if (m.seiten > 0) teile.push({ art: 'seiten', anzahl: m.seiten })
  if (m.sekunden > 0) {
    const minuten = Math.round(m.sekunden / 60)
    if (m.sekunden < 60) teile.push({ art: 'unterMinute', anzahl: 0 })
    else if (minuten < 120) teile.push({ art: 'minuten', anzahl: minuten })
    else teile.push({ art: 'stunden', anzahl: Math.round(m.sekunden / 360) / 10 })
  }
  if (m.tokens > 0) {
    const tausend = Math.round(m.tokens / 1000)
    if (m.tokens < 1000) teile.push({ art: 'textWenig', anzahl: 0 })
    else if (tausend < 1000) teile.push({ art: 'textTausend', anzahl: tausend })
    else teile.push({ art: 'textMillionen', anzahl: Math.round(m.tokens / 100000) / 10 })
  }
  return teile
}

/**
 * Breiten zweier Vergleichsbalken in Prozent des groesseren Betrags. `null`,
 * wenn einer der Betraege fehlt oder beide 0 sind — dann gibt es keinen
 * Vergleich. Ein Betrag ueber 0 bleibt mit mindestens 2 % sichtbar.
 */
export function balkenBreiten(a: number | null, b: number | null): [number, number] | null {
  if (a === null || b === null || a < 0 || b < 0) return null
  const max = Math.max(a, b)
  if (max === 0) return null
  const breite = (wert: number) => (wert === 0 ? 0 : Math.max(2, Math.round((wert / max) * 100)))
  return [breite(a), breite(b)]
}

/** Tag `JJJJ-MM-TT` als „30. November 2026" in der Sprache der Oberflaeche. */
export function datumLang(tag: string, locale: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tag)
  if (!m) throw new Error(`Datum muss die Form JJJJ-MM-TT haben (hier: "${tag}")`)
  const datum = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(datum)
}

/** Gerundeter Betrag ohne ueberfluessige Stellen: „12 €" bzw. „0,43 €". */
export function euroGerundet(eur: number, stellen: 0 | 2, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', minimumFractionDigits: stellen, maximumFractionDigits: stellen }).format(eur)
}
