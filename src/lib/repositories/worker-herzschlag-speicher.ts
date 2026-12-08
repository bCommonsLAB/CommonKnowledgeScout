/**
 * @fileoverview Schnittstelle der Domaene `worker_heartbeats` (Welle P4).
 *
 * Umsetzungen: `worker-herzschlag-mongo.ts` (Server) und `worker-herzschlag-sql.ts`
 * (PostgreSQL/PGlite); Fassade `worker-herzschlag-repo.ts`. Nur einfache Daten.
 */

import 'server-only'

/** Nach so vielen Sekunden ohne Herzschlag verschwindet der Eintrag (MongoDB: TTL-Index, SQL: beim Schreiben). */
export const HERZSCHLAG_TTL_SEKUNDEN = 7 * 24 * 3600

export interface WorkerHerzschlag {
  workerId: string
  pool: string
  pid: number
  host: string
  startedAt: Date
  lastSeen: Date
}

export interface HerzschlagSpeicher {
  /** Schreibt den Herzschlag eines Prozesses; `startedAt` nur beim ersten Mal. */
  schreiben(workerId: string, felder: { pool: string; pid: number; host: string }, jetzt: Date): Promise<void>
  /** Welche der Kennungen haben einen Herzschlag ab `cutoff`? */
  lebende(ids: string[], cutoff: Date): Promise<Set<string>>
}
