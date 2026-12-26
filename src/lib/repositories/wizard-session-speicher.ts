/**
 * @fileoverview Schnittstelle der Domaene `wizard_sessions` (Erfassungs-Assistent, Welle P3).
 *
 * Zwei Umsetzungen: MongoDB (`wizard-session-mongo.ts`, Server) und SQL
 * (`wizard-session-sql.ts`, PostgreSQL/PGlite). Fassade ist
 * `wizard-session-repo.ts`; die Wahl trifft `src/lib/db/umsetzung.ts`.
 * Ein- und Ausgaben sind einfache Daten ohne MongoDB-`_id` (Zielbild
 * Betriebsarten §11, Leitplanke 1). Der Wartekorb (`wizard_submissions`) hat
 * keine SQL-Umsetzung (Plan library-lebenszyklus §11.2).
 */

import 'server-only'
import type { WizardSession, WizardSessionEvent } from '@/types/wizard-session'

/** Ein Eintrag im zentralen Fehlerstack der Sitzung. */
export type WizardFehler = NonNullable<WizardSession['errors']>[number]

export interface WizardStatusAenderung {
  status: WizardSession['status']
  finalStepIndex?: number
  finalFileIds?: WizardSession['finalFileIds']
  finalFilePaths?: WizardSession['finalFilePaths']
  /** Nur bei `completed`. */
  completedAt?: Date
  /** Optional: Fehler ohne personenbezogene Daten. */
  fehler?: WizardFehler
}

export type WizardSitzungKurz = Pick<
  WizardSession,
  'sessionId' | 'templateId' | 'typeId' | 'libraryId' | 'status' | 'startedAt' | 'lastActivityAt' | 'completedAt'
>

export interface WizardSitzungenSpeicher {
  anlegen(sitzung: WizardSession): Promise<void>
  /** Haengt das Ereignis an; Fehler gehen zusaetzlich in den Fehlerstack, ein Job je einmal in `jobIds`. */
  ereignisAnhaengen(sessionId: string, event: WizardSessionEvent, jetzt: Date): Promise<void>
  statusSetzen(sessionId: string, aenderung: WizardStatusAenderung, jetzt: Date): Promise<void>
  lesen(sessionId: string): Promise<WizardSession | null>
  /** Juengste zuerst; Person ueber `userId` oder anonym ueber `sessionIdAnon`. */
  liste(person: { userId: string } | { sessionIdAnon: string }, limit: number): Promise<WizardSitzungKurz[]>
  zumJob(jobId: string): Promise<WizardSession | null>
  /** Nur fuer bewusstes Loeschen (`src/lib/quelle-loeschen/`): Durchlaeufe der Library mit den Feldern, die auf Dateien und Auftraege zeigen. */
  bezuege(libraryId: string): Promise<Array<Pick<WizardSession, 'sessionId' | 'jobIds' | 'finalFileIds' | 'events'>>>
  /** Entfernt die Durchlaeufe ganz. */
  entfernen(libraryId: string, sessionIds: string[]): Promise<number>
}
