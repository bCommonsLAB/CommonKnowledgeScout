/**
 * @fileoverview Domaene `external_jobs` in PostgreSQL/PGlite (Welle P4), Zugriffe des Workers.
 *
 * Holen ohne Doppelvergabe: EIN Ausdruck waehlt nach der gerechten Platzvergabe
 * (`external-jobs/fair-share.ts`: wenigste laufende Auftraege je Library, dann
 * am laengsten wartend, dann Library-ID, ohne Library zuletzt; in der Library
 * der aelteste), sperrt die Zeile mit `FOR UPDATE SKIP LOCKED` und setzt sie
 * auf `running`.
 *
 * - PostgreSQL: Haelt ein gleichzeitiger Zugriff die Zeile, wird sie
 *   uebersprungen; hat er sie schon umgestellt, prueft PostgreSQL `status =
 *   'queued'` an der neuen Fassung und nimmt sie nicht. Ergebnis dann null,
 *   wie in MongoDB, wenn das bewachte Update ins Leere geht.
 * - PGlite: eine Verbindung, jede Abfrage laeuft allein; der Ausdruck ist
 *   damit ohnehin atomar.
 */

import 'server-only'
import { and, asc, count, eq, lt, sql } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { externalJobs as j } from '@/lib/db/schema'
import type { JobWorkerSpeicher } from './external-jobs-speicher'
import { jobAus } from './external-jobs-sql-zeile'
import { zeilenAus } from './sql-zeilen'

function holenAusdruck(workerId: string, pool: string, jetzt: Date) {
  const zeit = jetzt.toISOString()
  return sql`
    WITH laufend AS (
      SELECT library_id, count(*) AS anzahl FROM external_jobs
      WHERE status = 'running' AND worker_pool_id = ${pool}
      GROUP BY library_id
    ), koepfe AS (
      SELECT DISTINCT ON (library_id) library_id, job_id, updated_at FROM external_jobs
      WHERE status = 'queued' AND worker_pool_id = ${pool}
      ORDER BY library_id, updated_at, job_id
    ), wahl AS (
      SELECT job_id FROM external_jobs
      WHERE job_id = (
        SELECT k.job_id FROM koepfe k
        LEFT JOIN laufend l ON l.library_id IS NOT DISTINCT FROM k.library_id
        ORDER BY coalesce(l.anzahl, 0), k.updated_at, k.library_id COLLATE "C" NULLS LAST
        LIMIT 1
      ) AND status = 'queued' AND worker_pool_id = ${pool}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE external_jobs
    SET status = 'running', updated_at = ${zeit}::timestamptz, worker_id = ${workerId}, claimed_at = ${zeit}::timestamptz
    FROM wahl WHERE external_jobs.job_id = wahl.job_id
    RETURNING external_jobs.job_id AS "jobId"`
}

export function sqlJobsWorker(db: Datenbank): JobWorkerSpeicher {
  const imPool = (pool: string, status: string) => and(eq(j.status, status), eq(j.workerPoolId, pool))
  return {
    async naechstenHolen(workerId, pool, jetzt) {
      const [geholt] = zeilenAus<{ jobId: string }>(await db.execute(holenAusdruck(workerId, pool, jetzt)))
      if (!geholt) return null
      const [zeile] = await db.select().from(j).where(eq(j.jobId, geholt.jobId))
      return zeile ? jobAus(zeile) : null
    },
    async wartende(limit, pool) {
      const zeilen = await db.select().from(j).where(imPool(pool, 'queued')).orderBy(asc(j.updatedAt), asc(j.jobId)).limit(limit)
      return zeilen.map(jobAus)
    },
    async zaehleLaufende(pool) {
      const [{ anzahl }] = await db.select({ anzahl: count() }).from(j).where(imPool(pool, 'running'))
      return anzahl
    },
    async lebenszeichenLaufender(limit, pool) {
      const zeilen = await db.select({ updatedAt: j.updatedAt }).from(j).where(imPool(pool, 'running')).limit(limit)
      return zeilen.map((z) => z.updatedAt)
    },
    async zaehleStillstehende(cutoff, pool) {
      const [{ anzahl }] = await db.select({ anzahl: count() }).from(j).where(and(imPool(pool, 'running'), lt(j.updatedAt, cutoff)))
      return anzahl
    },
    async stillstehendeFinden(cutoff, pool, eingrenzung, limit) {
      const bed = [imPool(pool, 'running'), lt(j.updatedAt, cutoff)]
      if (eingrenzung.userEmail) bed.push(eq(j.userEmail, eingrenzung.userEmail))
      if (eingrenzung.libraryId) bed.push(eq(j.libraryId, eingrenzung.libraryId))
      const zeilen = await db.select({ jobId: j.jobId, updatedAt: j.updatedAt, jobType: j.jobType, fileName: j.sourceName })
        .from(j).where(and(...bed)).orderBy(asc(j.updatedAt), asc(j.jobId)).limit(limit)
      return zeilen
    },
  }
}
