/**
 * Texte der oeffentlichen Verbrauchsseite: Anzeige-Werte aus
 * `lib/verbrauch/oeffentlich-format` in die Sprache der Oberflaeche bringen.
 * Ohne React — `t` kommt vom Aufrufer.
 */

import { euroGerundet, type KostenAnzeige, type MengeTeil } from '@/lib/verbrauch/oeffentlich-format'
import type { EnergieAnzeige } from '@/lib/verbrauch/oeffentlich-energie'
import { energieKurz, zahl } from '@/lib/verbrauch/format'

export type Uebersetzen = (key: string, params?: Record<string, string | number>) => string

/** „12 €", „mindestens 12 €", „noch ohne Preis", „kostet nichts" — nie eine erfundene 0. */
export function kostenText(a: KostenAnzeige, t: Uebersetzen, locale: string): string {
  switch (a.art) {
    case 'betrag': {
      if (a.eur === null) throw new Error('Kostenanzeige „betrag" ohne Betrag')
      const betrag = euroGerundet(a.eur, a.stellen, locale)
      // „≈" vor „mindestens": Ein Betrag mit Hochrechnung ist eine Schaetzung, keine Untergrenze.
      if (a.etwa === true) return t('verbrauch.betragEtwa', { betrag })
      return a.mindestens ? t('verbrauch.betragMindestens', { betrag }) : betrag
    }
    case 'unterCent':
      return t('verbrauch.betragUnterCent')
    case 'unvollstaendig':
      return t('verbrauch.preisUnvollstaendig')
    case 'kostenlos':
      return t('verbrauch.kostetNichts')
    case 'ohnePreis':
      return t('verbrauch.nochOhnePreis')
    case 'keinKurs':
    case 'leer':
      return '–'
    default: {
      const unerwartet: never = a.art
      throw new Error(`Unbekannte Kostenanzeige: "${String(unerwartet)}"`)
    }
  }
}

/** Energie neben einem Betrag des Aufbauens: „≈ 31 kWh“, „mindestens ≈ 31 kWh“ oder „ohne Angabe“; null = nichts zu nennen. */
export function energieText(a: EnergieAnzeige, t: Uebersetzen, locale: string): string | null {
  switch (a.art) {
    case 'leer':
      return null
    case 'ohneAngabe':
      return t('verbrauch.energieOhneAngabe')
    case 'wert': {
      const wert = energieKurz(a.wh, locale)
      return a.mindestens ? t('verbrauch.energieMindestens', { wert }) : wert
    }
    default: {
      const unerwartet: never = a
      throw new Error(`Unbekannte Energieanzeige: "${JSON.stringify(unerwartet)}"`)
    }
  }
}

/** Mengen eines Schritts als eine Zeile; „–", wenn nichts gemessen ist. */
export function mengeText(teile: ReadonlyArray<MengeTeil>, t: Uebersetzen, locale: string): string {
  if (teile.length === 0) return '–'
  return teile.map((teil) => t(`verbrauch.menge.${teil.art}`, { anzahl: zahl(teil.anzahl, locale) })).join(' · ')
}
