/**
 * @fileoverview Wartung von `external_jobs` in PostgreSQL/PGlite (Welle P4): verwaiste Jobs, Neustart.
 * Bedingungen wie in MongoDB; Aendern unter Zeilensperre (`external-jobs-sql-zeile.ts`).
 */

import 'server-only'
import { and, asc, eq, isNotNull, lt, ne } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { externalJobs as j } from '@/lib/db/schema'
import type { JobWartungSpeicher, VerwaistKandidat, VerwaistSchluessel } from './external-jobs-speicher'
import { aendern, dekodiere, type JobDoc } from './external-jobs-sql-zeile'

function istVerwaist(job: JobDoc, s: VerwaistSchluessel): boolean {
  return job.status === 'running' && job.workerId === s.workerId
}

export function sqlJobWartung(db: Datenbank): JobWartungSpeicher {
  return {
    async verwaisteKandidaten(eigeneWorkerId, cutoff, pool) {
      const zeilen = await db.select({ jobId: j.jobId, workerId: j.workerId, jobType: j.jobType, daten: j.daten }).from(j)
        .where(and(eq(j.status, 'running'), isNotNull(j.workerId), ne(j.workerId, eigeneWorkerId), lt(j.claimedAt, cutoff), eq(j.workerPoolId, pool)))
        .orderBy(asc(j.claimedAt), asc(j.jobId))
        .limit(50)
      return zeilen.map((z) => {
        const daten = dekodiere(z.daten) as { operation?: unknown; restartRequeues?: unknown }
        // Wie die Projektion in MongoDB: fehlende Felder fehlen.
        const kandidat: VerwaistKandidat = { jobId: z.jobId, workerId: String(z.workerId), job_type: z.jobType }
        if (daten.operation !== undefined) kandidat.operation = daten.operation as string
        if (daten.restartRequeues !== undefined) kandidat.restartRequeues = daten.restartRequeues as number
        return kandidat
      })
    },
    async neuEinreihen(s, jetzt) {
      return aendern(db, s.jobId, (job) => {
        if (!istVerwaist(job, s)) return false
        const bisher = typeof job.restartRequeues === 'number' ? job.restartRequeues : 0
        Object.assign(job, { status: 'queued', updatedAt: jetzt, restartRequeues: bisher + 1 })
        delete job.workerId
        delete job.claimedAt
        delete job.startLock
        return true
      })
    },
    async aufgeben(s, jetzt, error) {
      return aendern(db, s.jobId, (job) => {
        if (!istVerwaist(job, s)) return false
        Object.assign(job, { status: 'failed', updatedAt: jetzt, error })
        return true
      })
    },
    async processIdLoeschen(jobId, jetzt) {
      await aendern(db, jobId, (job) => {
        delete job.processId
        job.updatedAt = jetzt
        return true
      })
    },
  }
}
