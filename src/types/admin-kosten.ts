/**
 * @fileoverview Antworten der Admin-Routen `/api/admin/kosten` (Welle K7,
 * Plan „Kosten einer Library"). Geteilt von Route und Konto-Seite „Kosten".
 */

import type { ErschliessungAuswertung, SchrittSumme } from '@/lib/verbrauch/erschliessung-auswerten'
import type { HochrechnungEnergie } from '@/lib/verbrauch/energie'
import type { VerbrauchKostenStatus } from '@/lib/verbrauch/erschliessung-typen'
import type { DatenhaltungAnteil, DatenhaltungLibrary, DatenhaltungMonat, Gegenprobe, NichtMehrVorhanden } from './admin-datenhaltung'

/** Erstellen: alles, was seit Beginn der Messung gespeichert ist (einmalige Kosten). */
export interface KostenErstellen extends HochrechnungEnergie {
  /** Gemessene Energie in Wh, obere Grenze (`energie.ts`); mit `ohneAngabe > 0` eine Untergrenze. */
  energieWh: number
  /** Summe der bekannten Betraege; null = kein Preis bekannt oder nichts erfasst. */
  kostenUsd: number | null
  /** null, wenn kein Kurs gesetzt ist oder `kostenUsd` null ist. */
  kostenEur: number | null
  /** null = fuer diese Library ist noch nichts erfasst (nicht 0). */
  kostenStatus: VerbrauchKostenStatus | null
  jobs: number
  /** Aufrufe ohne Block des Secretary. */
  ohneAngabe: number
  /** true = mehr Eintraege als die Obergrenze; die Summe ist unvollstaendig. */
  abgeschnitten: boolean
  /** Zeit des aeltesten Eintrags (ISO): seit wann gemessen wird. */
  von: string | null
  /** Hochgerechneter Altbestand (K5), NEBEN `kostenUsd`; null = keine Hochrechnung gelaufen. */
  hochgerechnetUsd: number | null
  hochgerechnetEur: number | null
  /** Gemessene Kosten durch (gemessen + hochgerechnet), 0 bis 1; null, wenn kein Betrag bekannt ist. */
  gemessenAnteil: number | null
  /** true = der gemessene Betrag ist eine Untergrenze, der Anteil also auch. */
  gemessenAnteilMindestens: boolean
  /** Datum des Nachtrag-Laufs (ISO); null = keiner gelaufen. */
  hochrechnungVom: string | null
}

/** Befragen: die Fragen des gewaehlten Monats. */
export interface KostenBefragen {
  fragen: number
  /** null, wenn kein Kurs gesetzt ist. */
  kostenEur: number | null
  /** Neu berechnete Fragen ohne Preis — dann ist `kostenEur` eine Untergrenze. */
  ohnePreis: number
  abgeschnitten: boolean
}

export interface KostenZeile {
  libraryId: string
  /** null = die Library traegt keinen Namen. */
  label: string | null
  /** null nur zusammen mit `fehler`. */
  erstellen: KostenErstellen | null
  befragen: KostenBefragen | null
  /** Anteil an den Monatskosten (Welle K6) — ein Betrag oder ein ausdruecklicher Zustand, nie 0 statt „unbekannt". */
  datenhaltung: DatenhaltungAnteil
  /** Gesetzt, wenn das Lesen dieser Library gescheitert ist; die Zeile bleibt stehen. */
  fehler?: string
}

export interface KostenSumme {
  erstellen: Pick<KostenErstellen, 'kostenUsd' | 'kostenEur' | 'kostenStatus' | 'jobs' | 'ohneAngabe' | 'hochgerechnetUsd' | 'hochgerechnetEur' | 'gemessenAnteil' | 'gemessenAnteilMindestens' | 'energieWh' | 'hochgerechnetEnergieWh' | 'hochgerechnetEnergieUnvollstaendig'> & {
    /** Libraries, fuer die eine Hochrechnung steht. */
    hochgerechnetLibraries: number
    /** true, wenn eine Library abgeschnitten ist oder nicht gelesen wurde. */
    unvollstaendig: boolean
    /** Aeltester Eintrag ueber alle Libraries. */
    von: string | null
  }
  befragen: Pick<KostenBefragen, 'fragen' | 'kostenEur' | 'ohnePreis'> & { unvollstaendig: boolean }
  /** Libraries, deren Zeile ein `fehler` traegt. */
  fehler: number
}

export interface KostenUebersicht {
  monat: string
  /** false = `VERBRAUCH_USD_EUR_KURS` ist nicht gesetzt: keine Euro-Betraege. */
  kostenVerfuegbar: boolean
  libraries: KostenZeile[]
  summe: KostenSumme
  /** Der Monat als Ganzes: Betrag aus Belegen, Schnappschuss, was verteilt wurde. */
  datenhaltung: DatenhaltungMonat
  /** „Gemeinsam und verwaist": belegter Platz ohne Library; null ohne Schnappschuss. */
  gemeinsam: { belegtBytes: number; gemeinsamBytes: number; verwaistBytes: number } | null
  /** Libraries im Schnappschuss, die es nicht mehr gibt: ihr Anteil und ihre Groesse als eigene Zeile; null = keine. */
  nichtMehrVorhanden: NichtMehrVorhanden | null
  gegenprobe: Gegenprobe
}

export interface SchrittKosten extends SchrittSumme {
  kostenEur: number | null
  hochgerechnetEur: number | null
}

export interface KostenLibrary {
  libraryId: string
  label: string | null
  kostenVerfuegbar: boolean
  abgeschnitten: boolean
  von: string | null
  bis: string | null
  /** Datum des Nachtrag-Laufs (ISO); null = fuer diese Library ist keiner gelaufen. */
  hochrechnungVom: string | null
  gesamt: ErschliessungAuswertung['gesamt'] & { kostenEur: number | null; hochgerechnetEur: number | null }
  schritte: SchrittKosten[]
  /** Datenhaltung im gewaehlten Monat (Welle K6). */
  datenhaltung: DatenhaltungLibrary
}
