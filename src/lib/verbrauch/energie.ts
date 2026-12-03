/**
 * @fileoverview Energie des Aufbauens (Erschliessung) in Wattstunden — reine
 * Rechnung, ohne Datenbank (Owner-Entscheid 01.12.2026, Plan „Kosten einer
 * Library", O3).
 *
 * Kein Anbieter nennt einen Messwert. Alle Werte sind eine OBERE GRENZE:
 * - Tokens: 0,4 Wh je 1.000 Tokens — dieselbe Konstante wie bei den Fragen
 *   (`rechnen.ts`, unabhaengige Schaetzung von Epoch AI).
 * - Seite (Texterkennung) und Aufnahme-Minute (Transkription): je 1,2 Wh. Das
 *   ist eine ANNAHME des Owners — eine Seite bzw. eine Minute zaehlt wie 3.000
 *   Tokens. Keine zitierte Quelle, kein Messwert.
 * - Speichern (Aufbewahren) ist nicht enthalten.
 *
 * Gemessen: Die Energie wird JE AUFRUF gerechnet und beim Summieren als eigenes
 * Feld gefuehrt, nicht aus den Mengen der Summe. Grund: `summiereAufrufe` zaehlt
 * in `tokens`/`seiten`/`sekunden` auch die Zeilen von Aufrufen aus dem Speicher
 * — an der Summe ist nicht mehr erkennbar, was davon neu gerechnet wurde.
 * Aufrufe aus dem Speicher und Wege ohne Modell haben 0 Wh. Ein Aufruf „ohne
 * Angabe" hat KEINE Energie (nicht 0): Die Summe ist dann eine Untergrenze,
 * erkennbar an `ohneAngabe > 0`.
 *
 * Hochgerechnet: Seiten und Sekunden aus der Menge; Zeichen, Dokumente und
 * Artefakte aus der Energie je Einheit derselben Stichprobe wie der Preis.
 * Aeltere gespeicherte Posten ohne `energieWh` sind bei diesen drei Einheiten
 * UNBEKANNT (`null`) — es gibt keinen Ersatzwert.
 */

import type { VerbrauchAufruf, VerbrauchZeile } from './erschliessung-typen'
import type { HochrechnungEinheit, VerbrauchHochrechnung } from './hochrechnung-typen'
import { energieWh as tokenEnergieWh } from './rechnen'

/** Annahme (obere Grenze): eine Seite Texterkennung zaehlt wie 3.000 Tokens. */
export const WH_PRO_SEITE = 1.2
/** Annahme (obere Grenze): eine Minute Transkription zaehlt wie 3.000 Tokens. */
export const WH_PRO_MINUTE = 1.2

/** Wattstunden auf sechs Nachkommastellen — wie die Betraege in US-Dollar. */
export function rundeWh(wh: number): number {
  return Math.round(wh * 1e6) / 1e6
}

/** Energie einer gemessenen Menge in ihrer Einheit. */
export function mengeEnergieWh(einheit: VerbrauchZeile['einheit'], menge: number): number {
  switch (einheit) {
    case 'tokens': return tokenEnergieWh(menge)
    case 'seiten': return menge * WH_PRO_SEITE
    case 'sekunden': return (menge / 60) * WH_PRO_MINUTE
    default: {
      const unerwartet: never = einheit
      throw new Error(`Energie: unbekannte Einheit "${String(unerwartet)}"`)
    }
  }
}

/** Energie der Zeilen (Modell-Aufrufe), ungerundet — auch gescheiterte haben gerechnet. */
export function zeilenEnergieWh(zeilen: ReadonlyArray<VerbrauchZeile>): number {
  return zeilen.reduce((s, z) => s + mengeEnergieWh(z.einheit, z.menge), 0)
}

/** Energie eines Aufrufs; `null` = ohne Angabe (unbekannt, nicht 0). Speicher und Wege ohne Modell: 0. */
export function aufrufEnergieWh(a: VerbrauchAufruf): number | null {
  if (!a.angabe) return null
  if (a.ausSpeicher === true || a.kostenStatus === 'aus_speicher' || a.kostenStatus === 'kostenlos') return 0
  return zeilenEnergieWh(a.zeilen)
}

/** Summe der bekannten Energie; Aufrufe ohne Angabe fehlen darin (siehe `ohneAngabe` der Summe). */
export function aufrufeEnergieWh(aufrufe: ReadonlyArray<VerbrauchAufruf>): number {
  return rundeWh(aufrufe.reduce((s, a) => s + (aufrufEnergieWh(a) ?? 0), 0))
}

/**
 * Energie je Einheit eines hochgerechneten Postens: fest bei Seiten und
 * Sekunden, sonst aus der Stichprobe des Preises (`ausStichprobe`).
 */
export function energieWhJeEinheit(einheit: HochrechnungEinheit, ausStichprobe: number): number {
  if (einheit === 'seiten') return WH_PRO_SEITE
  if (einheit === 'sekunden') return WH_PRO_MINUTE / 60
  return ausStichprobe
}

/**
 * Energie eines gespeicherten Postens. `null` = unbekannt: ein aelterer Posten
 * je Zeichen, Dokument oder Artefakt ohne das Feld `energieWh`.
 */
export function postenEnergieWh(h: Pick<VerbrauchHochrechnung, 'einheit' | 'menge' | 'ohneModell' | 'energieWh'>): number | null {
  if (h.ohneModell) return 0
  if (typeof h.energieWh === 'number') return h.energieWh
  if (h.einheit === 'seiten' || h.einheit === 'sekunden') return rundeWh(h.menge * energieWhJeEinheit(h.einheit, 0))
  return null
}

/** Hochgerechnete Energie neben der gemessenen — wie die Betraege nie in ihr verrechnet. */
export interface HochrechnungEnergie {
  /** Summe der Posten mit bekannter Energie; `null` = keine Hochrechnung oder kein Posten mit bekannter Energie. */
  hochgerechnetEnergieWh: number | null
  /** true = mindestens ein Posten ohne bekannte Energie (aeltere Hochrechnung): die Summe ist eine Untergrenze. */
  hochgerechnetEnergieUnvollstaendig: boolean
}

export function hochrechnungEnergie(posten: ReadonlyArray<VerbrauchHochrechnung>): HochrechnungEnergie {
  const werte = posten.map(postenEnergieWh)
  const bekannt = werte.filter((w): w is number => w !== null)
  return {
    hochgerechnetEnergieWh: bekannt.length === 0 ? null : rundeWh(bekannt.reduce((s, w) => s + w, 0)),
    hochgerechnetEnergieUnvollstaendig: bekannt.length < werte.length,
  }
}

/** Was die Anzeigen von einer Summe brauchen (Auswertung, Admin-Zeile). */
export interface EnergieAngabe extends HochrechnungEnergie {
  energieWh: number
  /** Aufrufe ohne Angabe: Ihre Energie fehlt in `energieWh`. */
  ohneAngabe: number
}

export interface EnergieGesamt {
  /** Gemessen plus hochgerechnet, soweit bekannt. */
  wh: number
  /** true = ein Teil ist unbekannt (ohne Angabe, aeltere Hochrechnung, abgeschnitten gelesen): „mindestens". */
  mindestens: boolean
}

/** Gemessenes und Hochgerechnetes fuer die Anzeige zusammengezogen — immer mit „≈", bei Luecken „mindestens". */
export function energieGesamt(a: EnergieAngabe, unvollstaendig = false): EnergieGesamt {
  return {
    wh: rundeWh(a.energieWh + (a.hochgerechnetEnergieWh ?? 0)),
    mindestens: unvollstaendig || a.ohneAngabe > 0 || a.hochgerechnetEnergieUnvollstaendig,
  }
}
