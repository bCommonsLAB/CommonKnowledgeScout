/**
 * @fileoverview Datenhaltung in den Admin-Antworten (Welle K6): der Anteil
 * einer Library an den Monatskosten, der Monat als Ganzes und die Gegenprobe
 * fuer Sprachmodelle. Geteilt von Routen und Konto-Seiten „Kosten".
 */

import type { SammlungZeile } from '@/lib/speicher/zuordnen'
import type { SchnappschussAusloeser, SchnappschussSummen } from '@/lib/speicher/schnappschuss-typen'

/**
 * Warum eine Library einen Betrag hat oder nicht. Nur `verteilt` traegt eine
 * Zahl; alle anderen sind ausdrueckliche Zustaende, nie 0:
 * - `kein_beleg` — fuer den Monat ist kein Beleg „nach belegtem Platz" erfasst,
 * - `kein_schnappschuss` — fuer den Monat wurden die Groessen nicht gemessen,
 * - `schnappschuss_unvollstaendig` — gemessen, aber Sammlungen waren nicht
 *   lesbar; daraus wird nicht verteilt,
 * - `nicht_im_schnappschuss` — die Library kam nach der Messung dazu,
 * - `nichts_belegt` — die Library hat laut Messung keine Daten in der Datenbank.
 */
export const DATENHALTUNG_ZUSTAENDE = ['verteilt', 'kein_beleg', 'kein_schnappschuss', 'schnappschuss_unvollstaendig', 'nicht_im_schnappschuss', 'nichts_belegt'] as const
export type DatenhaltungZustand = (typeof DATENHALTUNG_ZUSTAENDE)[number]

export interface DatenhaltungAnteil {
  zustand: DatenhaltungZustand
  /** Anteil an den Monatskosten in Euro; nur bei `verteilt`. */
  betragEur: number | null
  /** Anteil am belegten Platz aller Libraries, 0 bis 1; nur mit Schnappschuss. */
  anteil: number | null
  /** Belegter Platz laut Schnappschuss; null ohne Schnappschuss oder ohne Zeile darin. */
  belegtBytes: number | null
  /** `verteilt` kennzeichnet den Betrag als Anteil an Belegen (nie gemessen); null ohne Betrag. */
  herkunft: 'verteilt' | null
}

export interface DatenhaltungMonat {
  monat: string
  /** Summe der Belege „nach belegtem Platz" im Monat; null = kein Beleg. */
  betragEur: number | null
  belege: number
  /** null = fuer den Monat gibt es keinen Schnappschuss. */
  schnappschuss: {
    genommenAm: string
    ausloeser: SchnappschussAusloeser
    summe: SchnappschussSummen
    /** true = Sammlungen waren nicht lesbar; aus diesem Schnappschuss wird nicht verteilt. */
    unvollstaendig: boolean
    /** Die nicht gelesenen Sammlungen mit Grund — sie fehlen in den Summen. */
    fehler: Array<{ name: string; grund: string }>
    /** Der wievielte Versuch des Monats das war. */
    versuche: number
    mehrfachBeansprucht: number
  } | null
  /** Was von `betragEur` tatsaechlich auf Libraries verteilt ist; null, wenn nicht verteilt wurde. */
  verteiltEur: number | null
}

/** Anteile von Libraries, die im Schnappschuss stehen, aber nicht mehr auf der Plattform — damit die Zeilen die Summe ergeben. */
export interface NichtMehrVorhanden {
  libraries: number
  /** Summe ihrer Anteile; null, wenn fuer den Monat nicht verteilt wurde. */
  betragEur: number | null
  belegtBytes: number
}

/** Rechnungen der Sprachmodelle gegen das, was je Frage und je Dokument gemessen ist. */
export interface Gegenprobe {
  monat: string
  /** Belege der Art Sprachmodelle im Monat; null = kein Beleg. */
  belegeEur: number | null
  belege: number
  /** Gemessen im Monat, in Euro, OHNE hochgerechnete Eintraege; null ohne Kurs oder wenn nichts mit Preis gemessen ist. */
  gemessenEur: number | null
  befragenEur: number | null
  erstellenEur: number | null
  /** true = dem Gemessenen fehlt etwas (Aufrufe ohne Preis, abgeschnitten, Library nicht gelesen). */
  gemessenUntergrenze: boolean
  /** `belegeEur − gemessenEur`; null, wenn eine der beiden Seiten fehlt. */
  differenzEur: number | null
  /** true = `differenzEur` ist eine Obergrenze („hoechstens"), weil das Gemessene eine Untergrenze ist. */
  differenzHoechstens: boolean
}

/** Datenhaltung EINER Library fuer die Detailseite. */
export interface DatenhaltungLibrary {
  monat: string
  anteil: DatenhaltungAnteil
  /** Der im Monat insgesamt verteilte Betrag; null = kein Beleg. */
  monatBetragEur: number | null
  /** Zeile der Library im Schnappschuss; null ohne Schnappschuss oder ohne Zeile. */
  schnappschuss: {
    genommenAm: string
    dokumente: number
    datenBytes: number
    speicherBytes: number
    indexBytes: number
    belegtBytes: number
    sammlungen: SammlungZeile[]
  } | null
}
