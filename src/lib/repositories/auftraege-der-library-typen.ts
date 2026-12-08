/**
 * @fileoverview Typen und Konstanten der Naht `auftraegeDerLibrary` (Welle H4).
 *
 * Eigene Datei, damit die Umsetzungen (`-lokal.ts`, `-web.ts`) sie ohne
 * Kreis mit der Wahlstelle (`auftraege-der-library.ts`) importieren.
 */

import type { ExternalJob, ExternalJobStatus } from '@/types/external-job'
import type { JobListenFilter, JobZaehlFilter } from './external-jobs-speicher'

/** Filter der Liste ohne Library (die Naht hat ihre Library). */
export type AuftragsFilter = Omit<JobListenFilter, 'libraryId'>
export type AuftragsZaehlFilter = Omit<JobZaehlFilter, 'libraryId'>

/** Woran der juengste eigene Auftrag in der Library gesucht wird. */
export type AuftragsSuche =
  | { nach: 'quelle-id'; itemId: string }
  | { nach: 'quelle-name'; name: string }
  | { nach: 'datei-id'; fileId: string }

export const AUFTRAGS_SUCHEN: ReadonlySet<AuftragsSuche['nach']> = new Set(['quelle-id', 'quelle-name', 'datei-id'])

/**
 * Ausgang von Abbrechen und Neu-Einreihen. „nicht-gefunden“ heisst auch
 * „gehoert dir nicht“: Sonst waere die Antwort eine Auskunft darueber, welche
 * fremden Auftraege es gibt (wie `job_abbrechen`).
 */
export interface SteuerErgebnis {
  ergebnis: 'erledigt' | 'nicht-gefunden' | 'unpassender-status'
  /** Status nach dem Versuch; null, wenn es keinen eigenen Auftrag gibt. */
  status: ExternalJobStatus | null
}

export const STEUER_ERGEBNISSE: ReadonlySet<SteuerErgebnis['ergebnis']> = new Set(['erledigt', 'nicht-gefunden', 'unpassender-status'])

/** Status, aus denen ein Abbruch etwas bewirkt. */
export const ABBRECHBAR: ReadonlySet<ExternalJobStatus> = new Set(['queued', 'running'])
/** Status, aus denen ein Auftrag neu eingereiht wird (wie „Neu starten“ im Auftrags-Panel). */
export const NEU_EINREIHBAR: ReadonlySet<ExternalJobStatus> = new Set(['failed', 'completed'])

export interface AuftraegeDerLibrary {
  /**
   * Eigene Auftraege, neueste zuerst. `aufDiesemGeraet` (H4b-2) nennt nur die
   * Sicht beider Orte: die Auftraege der Seite, die in der Datenbank dieses
   * Geraets liegen (Trace und Loeschen gehen dort nach Auftrags-ID).
   */
  liste(
    userEmail: string,
    filter: AuftragsFilter,
    seite: { skip: number; limit: number },
  ): Promise<{ items: ExternalJob[]; total: number; aufDiesemGeraet?: string[] }>
  /** Ein eigener Auftrag dieser Library; sonst null. */
  holen(userEmail: string, jobId: string): Promise<ExternalJob | null>
  zaehleNachStatus(userEmail: string, filter: AuftragsZaehlFilter): Promise<Record<string, number>>
  batchNamen(userEmail: string): Promise<string[]>
  aeltesteWartende(userEmail: string, filter: AuftragsZaehlFilter): Promise<Date | null>
  neuester(userEmail: string, suche: AuftragsSuche): Promise<ExternalJob | null>
  /**
   * Setzt einen eigenen wartenden oder laufenden Auftrag auf `failed`
   * (Abgebrochen heisst gescheitert, nicht erledigt). `wo` steht im
   * Fehlertext; an der Web-Instanz nennt sie selbst das Geraet.
   */
  abbrechen(userEmail: string, jobId: string, wo: string): Promise<SteuerErgebnis>
  /** Stellt einen eigenen beendeten Auftrag zurueck in die Warteschlange; der Worker holt ihn. */
  neuEinreihen(userEmail: string, jobId: string): Promise<SteuerErgebnis>
}
