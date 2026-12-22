/**
 * @fileoverview Schnittstelle der Domaene `erschliessung_verbrauch` (Welle P1).
 *
 * Zwei Umsetzungen: MongoDB (`erschliessung-verbrauch-mongo.ts`, eine Sammlung
 * je Library) und SQL (`erschliessung-verbrauch-sql.ts`, eine Tabelle mit
 * Spalte `library_id`). Fassaden sind `erschliessung-verbrauch-repo.ts`
 * (Messung, Lesen) und `erschliessung-hochrechnung-repo.ts` (Nachtrag K5);
 * sie pruefen die Eingaben, die Umsetzungen speichern nur.
 */

import 'server-only'
import type { VerbrauchAufruf } from '@/lib/verbrauch/erschliessung-typen'
import type {
  ErschliessungVerbrauchDocument, VerbrauchLesenFilter, VerbrauchSchluessel,
} from './erschliessung-verbrauch-repo'

/** Felder der Auswertung je Schritt (K7). */
export type VerbrauchAuswertungsEintrag = Pick<ErschliessungVerbrauchDocument,
  'jobId' | 'schritt' | 'sourceItemId' | 'zeit' | 'aufrufe' | 'herkunft' | 'hochrechnung' | 'updatedAt'>

export type VerbrauchGemessenRoh = Pick<ErschliessungVerbrauchDocument, 'jobId' | 'schritt' | 'sourceItemId' | 'aufrufe'>

export interface HochrechnungErsetzt {
  geschrieben: number
  /** Dokumente frueherer Laeufe, die entfernt wurden. */
  ersetzt: number
  /** Kennungen der abgeloesten Laeufe. */
  ersetzteLaeufe: string[]
}

export interface ErschliessungVerbrauchSpeicher {
  /** Haengt den Aufruf an den gemessenen Eintrag von Job und Schritt; idempotent je `prozessId`. */
  haengeAufrufAn(schluessel: VerbrauchSchluessel, aufruf: VerbrauchAufruf, jetzt: string): Promise<'gespeichert' | 'schon_vorhanden'>
  /**
   * Ersetzt die Aufrufe eines GEMESSENEN Eintrags (Korrektur des OCR-Preises).
   * `false`, wenn der Eintrag seit `stand` (`updatedAt` beim Lesen) geaendert
   * wurde: Dann ist nichts geschrieben, ein neuer Aufruf geht nicht verloren.
   */
  ersetzeAufrufe(ort: { libraryId: string; jobId: string; schritt: VerbrauchSchluessel['schritt'] }, aufrufe: VerbrauchAufruf[], stand: string, jetzt: string): Promise<boolean>
  /** Eintraege ohne `_id`, neueste `zeit` zuerst. */
  lese(libraryId: string, filter: VerbrauchLesenFilter, limit: number): Promise<ErschliessungVerbrauchDocument[]>
  /** Gemessene und hochgerechnete Eintraege, neueste zuerst, hoechstens `limit`. */
  leseFuerAuswertung(libraryId: string, limit: number): Promise<VerbrauchAuswertungsEintrag[]>
  /** `prozessId` aller Aufrufe gemessener Eintraege (ohne Doppelte). */
  leseProzessIds(libraryId: string): Promise<unknown[]>
  /** Gemessene Eintraege, hoechstens `limit`, ohne feste Reihenfolge. */
  leseGemessene(libraryId: string, limit: number): Promise<VerbrauchGemessenRoh[]>
  /** Hochgerechnete Eintraege ohne `_id`. */
  leseHochrechnungen(libraryId: string): Promise<ErschliessungVerbrauchDocument[]>
  /** Schreibt die Eintraege eines Laufs und entfernt danach die der aelteren Laeufe. */
  ersetzeHochrechnung(libraryId: string, lauf: string, docs: ErschliessungVerbrauchDocument[]): Promise<HochrechnungErsetzt>
}
