/**
 * @fileoverview Domaene `external_jobs` in PostgreSQL/PGlite (Welle P4), Trace eines Auftrags.
 *
 * Der Trace liegt in `daten.trace` (Spans und Ereignisse); die Updates bilden
 * die aus MongoDB nach: `traceAnlegen` und `spanBeenden` lassen `updatedAt`
 * unberuehrt, `spanBeenden` wirft ohne Span-Liste (MongoDB: „path must exist“).
 */

import 'server-only'
import type { Datenbank } from '@/lib/db/postgres'
import type { JobTraceSpeicher } from './external-jobs-speicher'
import { aendern, listeAn, objektAn, type JobDoc } from './external-jobs-sql-zeile'

export function sqlJobsTrace(db: Datenbank): JobTraceSpeicher {
  return {
    async traceAnlegen(jobId, jetzt) {
      await aendern(db, jobId, (job) => {
        const trace = objektAn(job, 'trace')
        trace.spans = [{ spanId: 'job', name: 'job', status: 'running', startedAt: jetzt }]
        trace.events = []
        return true
      })
    },
    async spanStarten(jobId, span, jetzt) {
      const { spanId, parentSpanId, name, phase, startedAt, attributes } = span
      await aendern(db, jobId, (job) => {
        listeAn(objektAn(job, 'trace'), 'spans').push({ spanId, parentSpanId, name, phase, status: 'running', startedAt, attributes })
        job.updatedAt = jetzt
        return true
      })
    },
    async spanBeenden(jobId, spanId, status, jetzt, attributes) {
      await aendern(db, jobId, (job) => {
        const spans = (job.trace as JobDoc | undefined)?.spans
        if (!Array.isArray(spans)) throw new Error(`external_jobs: Auftrag ${jobId} hat keine Span-Liste (trace.spans)`)
        const offen = (spans as JobDoc[]).filter((s) => s.spanId === spanId && !Object.prototype.hasOwnProperty.call(s, 'endedAt'))
        for (const s of offen) {
          s.endedAt = jetzt
          s.status = status
          if (attributes !== undefined) s.attributes = attributes
        }
        return offen.length > 0
      })
    },
    async ereignisAnhaengen(jobId, ereignis) {
      await aendern(db, jobId, (job) => {
        const trace = objektAn(job, 'trace')
        const aktuell = typeof trace.currentSpanId === 'string' && trace.currentSpanId ? trace.currentSpanId : undefined
        const spanId = ereignis.spanId || aktuell
        const { eventId, ts, name, level, message, attributes } = ereignis
        listeAn(trace, 'events').push({ eventId, ts, spanId, name, level, message, attributes })
        job.updatedAt = ts
        if (spanId) trace.currentSpanId = spanId
        return true
      })
    },
  }
}
