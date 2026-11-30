/**
 * @fileoverview Darstellung der Admin-Sicht „Kosten" (Welle K7): Betrag mit
 * Status, Menge, Preis je Einheit. Reine Funktionen ohne React.
 *
 * Ehrlichkeitsregeln des Plans: Untergrenze mit „≥", fehlender Preis heisst
 * „ohne Preis" (nie 0), ein Weg ohne Modell „0 €" mit „kein Modell", und
 * „nichts erfasst" ist keine Zahl.
 */

import type { VerbrauchKostenStatus, VerbrauchSchritt } from './erschliessung-typen'

const LOCALE = 'de-DE'

export const SCHRITT_NAMEN: Record<VerbrauchSchritt, string> = {
  extraktion: 'Extraktion',
  transformation: 'Transformation',
  uebersetzung: 'Übersetzung',
  einbettung: 'Einbettung',
  bildanalyse: 'Bildanalyse',
  cover: 'Cover-Bild',
  beziehungen: 'Beziehungen',
  ueberschneidung: 'Überschneidung',
  nicht_zugeordnet: 'Nicht zugeordnet',
}

export type Waehrung = 'EUR' | 'USD'

export function zahl(n: number): string {
  return new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 }).format(n)
}

/** Betrag mit so vielen Stellen, dass auch Bruchteile eines Cents lesbar bleiben; 0 ohne Nachkommastellen. */
export function geld(betrag: number, waehrung: Waehrung): string {
  const groesse = Math.abs(betrag)
  const stellen = groesse === 0 ? [0, 0] : groesse >= 1 ? [2, 2] : groesse >= 0.01 ? [3, 3] : [3, 6]
  return new Intl.NumberFormat(LOCALE, { style: 'currency', currency: waehrung, minimumFractionDigits: stellen[0], maximumFractionDigits: stellen[1] }).format(betrag)
}

export interface BetragAngabe {
  kostenUsd: number | null
  kostenEur: number | null
  kostenStatus: VerbrauchKostenStatus | null
}

export interface BetragText {
  text: string
  /** Erklaerung zum Betrag; null, wenn der Betrag fuer sich steht. */
  hinweis: string | null
}

/** Euro, wenn ein Kurs gesetzt ist; sonst der gemessene Betrag in US-Dollar. null = kein Betrag. */
function betrag(a: BetragAngabe): string | null {
  if (a.kostenEur !== null) return geld(a.kostenEur, 'EUR')
  if (a.kostenUsd !== null) return geld(a.kostenUsd, 'USD')
  return null
}

/** Betrag und Hinweis nach Kostenstatus. Wirft bei einem Status mit Betrag, dem der Betrag fehlt. */
export function betragText(a: BetragAngabe): BetragText {
  switch (a.kostenStatus) {
    case null:
      return { text: 'noch nichts erfasst', hinweis: null }
    case 'unbekannt':
      return { text: 'ohne Preis', hinweis: 'für diese Aufrufe ist kein Preis bekannt' }
    case 'kostenlos':
      return { text: geld(0, 'EUR'), hinweis: 'kein Modell' }
    case 'aus_speicher':
      return { text: geld(0, 'EUR'), hinweis: 'aus dem Speicher' }
    case 'bekannt':
    case 'untergrenze': {
      const text = betrag(a)
      if (text === null) throw new Error(`Kostenstatus "${a.kostenStatus}" ohne Betrag`)
      return a.kostenStatus === 'bekannt'
        ? { text, hinweis: null }
        : { text: `≥ ${text}`, hinweis: 'Untergrenze: ein Teil der Aufrufe hat keinen Preis' }
    }
  }
}

export interface MengeAngabe {
  tokens: number
  seiten: number
  sekunden: number
}

/** „80 Seiten", „161 s", „92.160 Tokens"; mehrere Einheiten mit „ · " verbunden, ohne Menge „–". */
export function mengeText(m: MengeAngabe): string {
  const teile: string[] = []
  if (m.seiten > 0) teile.push(`${zahl(m.seiten)} ${m.seiten === 1 ? 'Seite' : 'Seiten'}`)
  if (m.sekunden > 0) teile.push(`${zahl(m.sekunden)} s`)
  if (m.tokens > 0) teile.push(`${zahl(m.tokens)} Tokens`)
  return teile.length > 0 ? teile.join(' · ') : '–'
}

/**
 * Preis je Einheit — nur wenn der Schritt genau EINE Einheit mit Menge hat und
 * der Betrag vollstaendig bekannt ist; sonst „–" (eine Untergrenze ist kein Preis).
 */
export function jeEinheitText(s: MengeAngabe & BetragAngabe): string {
  if (s.kostenStatus !== 'bekannt') return '–'
  const kosten = s.kostenEur ?? s.kostenUsd
  if (kosten === null) return '–'
  const waehrung: Waehrung = s.kostenEur !== null ? 'EUR' : 'USD'
  const einheiten = [
    { menge: s.seiten, teiler: 1, name: 'je Seite' },
    { menge: s.sekunden, teiler: 1 / 60, name: 'je Minute' },
    { menge: s.tokens, teiler: 1 / 1000, name: 'je 1.000 Tokens' },
  ].filter((e) => e.menge > 0)
  if (einheiten.length !== 1) return '–'
  const e = einheiten[0]
  return `${geld(kosten / (e.menge * e.teiler), waehrung)} ${e.name}`
}

/** „3 Aufrufe ohne Angabe"; null, wenn jeder Aufruf eine Angabe trägt. */
export function ohneAngabeText(ohneAngabe: number): string | null {
  if (ohneAngabe <= 0) return null
  return ohneAngabe === 1 ? '1 Aufruf ohne Angabe' : `${zahl(ohneAngabe)} Aufrufe ohne Angabe`
}

/** Fragen eines Monats: Betrag in Euro, als Untergrenze, sobald Fragen ohne Preis dabei sind. */
export function befragenText(b: { fragen: number; kostenEur: number | null; ohnePreis: number }): BetragText {
  if (b.fragen === 0) return { text: 'keine Fragen', hinweis: null }
  const fragen = b.fragen === 1 ? '1 Frage' : `${zahl(b.fragen)} Fragen`
  if (b.kostenEur === null) return { text: fragen, hinweis: 'kein Kurs gesetzt, daher kein Euro-Betrag' }
  if (b.ohnePreis === 0) return { text: geld(b.kostenEur, 'EUR'), hinweis: fragen }
  return { text: `≥ ${geld(b.kostenEur, 'EUR')}`, hinweis: `${fragen}, davon ${zahl(b.ohnePreis)} ohne Preis` }
}

/** „30.11.2026"; null → „–". */
export function datumText(iso: string | null): string {
  if (iso === null) return '–'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) throw new Error(`Ungültiges Datum: "${iso}"`)
  return new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(d)
}
