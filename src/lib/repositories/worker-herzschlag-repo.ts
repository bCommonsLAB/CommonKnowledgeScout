/**
 * @fileoverview Repository der Sammlung `worker_heartbeats` (Herzschlag der Job-Prozesse).
 *
 * @description
 * Fassade der Domaene (P4, `library-lebenszyklus.plan.md` §11.8): MongoDB oder
 * PostgreSQL/PGlite nach `KS_DB_MODE`, Schnittstelle in
 * `worker-herzschlag-speicher.ts`. Die Logik (Prozess-Kennung, Schwellen,
 * Timer) liegt in `src/lib/external-jobs/worker-herzschlag.ts`; hier nur
 * Lesen und Schreiben.
 */

import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import { mongoHerzschlag } from './worker-herzschlag-mongo'
import type { HerzschlagSpeicher } from './worker-herzschlag-speicher'
import { sqlHerzschlag } from './worker-herzschlag-sql'

export type { WorkerHerzschlag } from './worker-herzschlag-speicher'

function herzschlag(): Promise<HerzschlagSpeicher> {
  return waehleUmsetzung({ mongodb: mongoHerzschlag, postgres: sqlHerzschlag })
}

/** Schreibt den Herzschlag eines Prozesses (Upsert auf `workerId`). */
export async function upsertHerzschlag(
  workerId: string,
  felder: { pool: string; pid: number; host: string },
  jetzt: Date,
): Promise<void> {
  await (await herzschlag()).schreiben(workerId, felder, jetzt)
}

/** Welche der Kennungen haben einen Herzschlag ab `cutoff`? */
export async function findeLebendeWorkerIds(ids: string[], cutoff: Date): Promise<Set<string>> {
  return (await herzschlag()).lebende(ids, cutoff)
}
