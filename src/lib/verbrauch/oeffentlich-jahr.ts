/**
 * @fileoverview Oeffentliche Verbrauchsseite: Kachel „Aufbewahren" und der
 * Kasten „Ein Jahr im Vergleich" (Welle K6). Reine Funktionen ohne Texte.
 *
 * Der Vergleich gilt nur, wenn alle drei Teile fuer den Zeitraum bekannt sind,
 * den er nennt: Aufbauen (einmalig), Fragen (zwoelf Monate), Aufbewahren (alle
 * zwoelf Monate). Sonst zeigt die Seite, was bekannt ist, und sagt, was fehlt
 * — aus einem Monat werden nie zwoelf gemacht.
 */

import type { AufbewahrenAntwort } from './oeffentlich-aufbewahren'
import { JAHR_MONATE } from './oeffentlich-aufbewahren'
import { kostenAnzeige, type KostenAnzeige } from './oeffentlich-format'

/** Ein verteilter Betrag: gerundet und immer mit „≈" (Anteil an Belegen, kein Messwert). */
export function etwaAnzeige(eur: number): KostenAnzeige {
  if (!Number.isFinite(eur) || eur < 0) throw new Error(`etwaAnzeige: ungültiger Betrag "${eur}"`)
  const stellen = eur >= 10 ? 0 : 2
  const faktor = stellen === 0 ? 1 : 100
  const gerundet = Math.round(eur * faktor) / faktor
  if (gerundet === 0 && eur > 0) return { art: 'unterCent', eur: null, stellen: 2, mindestens: false, etwa: true }
  return { art: 'betrag', eur: gerundet, stellen, mindestens: false, etwa: true }
}

/** Kachel „Aufbewahren": der Betrag des laufenden Monats; null = es gibt keinen (die Seite nennt den Zustand). */
export function aufbewahrenAnzeige(a: Pick<AufbewahrenAntwort, 'zustand' | 'betragEur'>): KostenAnzeige | null {
  if (a.zustand !== 'verteilt') return null
  if (a.betragEur === null) throw new Error('Aufbewahren „verteilt" ohne Betrag')
  return etwaAnzeige(a.betragEur)
}

export interface JahrVergleich {
  /** true = alle drei Teile sind fuer ihren Zeitraum bekannt; nur dann gibt es Balken. */
  vollstaendig: boolean
  /** null = fuer diesen Teil liegt kein Betrag vor. */
  aufbauen: KostenAnzeige | null
  fragen: KostenAnzeige | null
  /** `monate` = bekannte Monate von zwoelf; der Betrag ist die Summe genau dieser Monate. */
  aufbewahren: { anzeige: KostenAnzeige; monate: number } | null
}

const mitBetrag = (a: KostenAnzeige): KostenAnzeige | null => (a.art === 'betrag' && a.eur !== null ? a : null)

/** `aufbauen` = die Anzeige der Kachel „Aufbauen" (einmalig, ggf. mit „≈" oder „mindestens"). */
export function jahrVergleich(aufbauen: KostenAnzeige, jahr: AufbewahrenAntwort['jahr']): JahrVergleich {
  const a = mitBetrag(aufbauen)
  const f = mitBetrag(kostenAnzeige(jahr.fragen.kostenEur, jahr.fragen.kostenStatus, jahr.fragen.abgeschnitten))
  const h = jahr.aufbewahren.betragEur === null || jahr.aufbewahren.monateBekannt === 0
    ? null
    : { anzeige: etwaAnzeige(jahr.aufbewahren.betragEur), monate: jahr.aufbewahren.monateBekannt }
  return {
    vollstaendig: a !== null && f !== null && h !== null && h.monate === JAHR_MONATE && h.anzeige.art === 'betrag',
    aufbauen: a,
    fragen: f,
    aufbewahren: h,
  }
}

/**
 * Breiten mehrerer Vergleichsbalken in Prozent des groessten Betrags. `null`,
 * wenn ein Betrag fehlt oder alle 0 sind. Ein Betrag ueber 0 bleibt mit
 * mindestens 2 % sichtbar.
 */
export function balkenBreitenListe(werte: ReadonlyArray<number | null>): number[] | null {
  if (werte.length === 0 || werte.some((w) => w === null || w < 0)) return null
  const zahlen = werte as ReadonlyArray<number>
  const max = Math.max(...zahlen)
  if (max === 0) return null
  return zahlen.map((wert) => (wert === 0 ? 0 : Math.max(2, Math.round((wert / max) * 100))))
}
