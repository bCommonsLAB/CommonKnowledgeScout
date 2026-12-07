/**
 * @fileoverview Domaene `external_jobs` in PostgreSQL/PGlite (Welle P4), Schreibzugriffe.
 * Schnittstelle in `external-jobs-speicher.ts`, Tabelle in `src/lib/db/schema/external-jobs.ts`.
 *
 * Die Start-Sperre ist EIN UPDATE mit der Bedingung aus MongoDB (keine Sperre
 * oder `failed`). Alles, was verschachtelte Teile aendert (Schritte, Parameter,
 * Protokoll), geht ueber `aendern()` (Zeilensperre, `external-jobs-sql-zeile.ts`)
 * und bildet die MongoDB-Updates in JavaScript nach. Lesen, Worker und Trace
 * liegen in `external-jobs-sql-lesen.ts`, `-worker.ts` und `-trace.ts`.
 */

import 'server-only'
import { and, eq, isNull, or } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { externalJobs } from '@/lib/db/schema'
import { istUnberuehrt } from '@/lib/external-jobs/job-unberuehrt-filter'
import type { ExternalJobStep } from '@/types/external-job'
import type { ExternalJobsSpeicher, JobSchreibSpeicher } from './external-jobs-speicher'
import { sqlJobsLesen } from './external-jobs-sql-lesen'
import { sqlJobsTrace } from './external-jobs-sql-trace'
import { sqlJobsWorker } from './external-jobs-sql-worker'
import { aendern, kodiere, listeAn, objektAn, zeileAus, type JobDoc } from './external-jobs-sql-zeile'

/** Zielstatus, bei dem `updateStep` einen Schritt nicht noch einmal aendert (Idempotenz). */
const SCHRITT_ZIELE = new Set<string>(['completed', 'failed', 'running'])

function sqlJobsSchreiben(db: Datenbank): JobSchreibSpeicher {
  return {
    async anlegen(job) {
      await db.insert(externalJobs).values(zeileAus(job as unknown as JobDoc))
    },
    async loeschen(jobId) {
      const geloescht = await db.delete(externalJobs).where(eq(externalJobs.jobId, jobId)).returning({ jobId: externalJobs.jobId })
      return geloescht.length === 1
    },
    async felderSetzen(jobId, felder, jetzt) {
      await aendern(db, jobId, (job) => { Object.assign(job, felder, { updatedAt: jetzt }); return true })
    },
    async statusSetzen(jobId, status, extra, jetzt, erwartet) {
      return aendern(db, jobId, (job) => {
        if (erwartet !== undefined && job.status !== erwartet) return false
        Object.assign(job, { status, updatedAt: jetzt, ...extra })
        if (status === 'completed') delete job.error
        return true
      })
    },
    async fehlschlagWennUnberuehrt(jobId, error, jetzt) {
      return aendern(db, jobId, (job) => {
        if (!istUnberuehrt({ status: String(job.status), steps: job.steps as ExternalJobStep[] | undefined })) return false
        Object.assign(job, { status: 'failed', updatedAt: jetzt, error })
        return true
      })
    },
    async startSperreSetzen(jobId, lock, prozess, jetzt) {
      const gesetzt = await db.update(externalJobs)
        .set({ startLock: kodiere(lock), status: 'running', updatedAt: jetzt, workerId: prozess, claimedAt: jetzt })
        .where(and(eq(externalJobs.jobId, jobId), or(isNull(externalJobs.startLock), eq(externalJobs.status, 'failed'))))
        .returning({ jobId: externalJobs.jobId })
      return gesetzt.length === 1
    },
    async startVersuchZaehlen(jobId, jetzt) {
      let versuche: number | null = null
      await aendern(db, jobId, (job) => {
        const bisher = job.workerStartAttempts
        if (bisher !== undefined && bisher !== null && typeof bisher !== 'number') throw new Error(`external_jobs: workerStartAttempts ist keine Zahl (${jobId})`)
        versuche = (bisher ?? 0) + 1
        Object.assign(job, { workerStartAttempts: versuche, updatedAt: jetzt })
        return true
      })
      return versuche
    },
    async fuerNeustartEinreihen(jobId, jetzt) {
      return aendern(db, jobId, (job) => {
        if (job.status === 'running') return false
        Object.assign(job, { status: 'queued', updatedAt: jetzt, workerStartAttempts: 0 })
        delete job.error
        delete job.processId
        return true
      })
    },
    async logAnhaengen(jobId, eintrag, jetzt) {
      await aendern(db, jobId, (job) => {
        listeAn(job, 'logs').push({ timestamp: jetzt, ...eintrag })
        job.updatedAt = jetzt
        return true
      })
    },
    async parameterMischen(jobId, params, jetzt) {
      await aendern(db, jobId, (job) => {
        job.parameters = { ...objektAn(job, 'parameters'), ...params }
        job.updatedAt = jetzt
        return true
      })
    },
    async secretaryZeitenSetzen(jobId, patch, jetzt, nurWennFehlt) {
      return aendern(db, jobId, (job) => {
        const secretary = objektAn(objektAn(objektAn(job, 'parameters'), 'timings'), 'secretary')
        if (nurWennFehlt !== undefined && Object.prototype.hasOwnProperty.call(secretary, nurWennFehlt)) return false
        Object.assign(secretary, patch)
        job.updatedAt = jetzt
        return true
      })
    },
    async schrittAendern(jobId, name, patch, spanId, jetzt) {
      return aendern(db, jobId, (job) => {
        const steps = Array.isArray(job.steps) ? (job.steps as JobDoc[]) : []
        const ziel = patch.status !== undefined && SCHRITT_ZIELE.has(patch.status) ? patch.status : undefined
        const schritt = steps.find((s) => s.name === name && (ziel === undefined || s.status !== ziel))
        if (!schritt) return false
        Object.assign(schritt, patch)
        job.updatedAt = jetzt
        if (patch.status === 'running' && spanId) objektAn(job, 'trace').currentSpanId = spanId
        return true
      })
    },
    async metaAnhaengen(jobId, meta, source, jetzt) {
      await aendern(db, jobId, (job) => {
        listeAn(job, 'metaHistory').push({ at: jetzt, meta, source })
        job.cumulativeMeta = { ...objektAn(job, 'cumulativeMeta'), ...meta }
        job.updatedAt = jetzt
        return true
      })
    },
  }
}

/** Alle Zugriffe der Domaene in PostgreSQL/PGlite. */
export function sqlExternalJobs(db: Datenbank): ExternalJobsSpeicher {
  return { ...sqlJobsSchreiben(db), ...sqlJobsTrace(db), ...sqlJobsLesen(db), ...sqlJobsWorker(db) }
}
