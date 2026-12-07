/**
 * @fileoverview Domaene `external_jobs` in MongoDB (Welle P4), Trace eines Auftrags.
 * Updates unveraendert aus `src/lib/external-jobs-repository.ts` vor der Welle.
 */

import 'server-only'
import type { UpdateOptions } from 'mongodb'
import { jobsSammlung } from './external-jobs-mongo-sammlung'
import type { JobTraceSpeicher } from './external-jobs-speicher'

export function mongoJobsTrace(): JobTraceSpeicher {
  return {
    async traceAnlegen(jobId, jetzt) {
      await (await jobsSammlung()).updateOne(
        { jobId },
        { $set: { 'trace.spans': [{ spanId: 'job', name: 'job', status: 'running', startedAt: jetzt }], 'trace.events': [] } },
      )
    },
    async spanStarten(jobId, span, jetzt) {
      const { spanId, parentSpanId, name, phase, startedAt, attributes } = span
      await (await jobsSammlung()).updateOne(
        { jobId },
        { $push: { 'trace.spans': { spanId, parentSpanId, name, phase, status: 'running', startedAt, attributes } }, $set: { updatedAt: jetzt } },
      )
    },
    async spanBeenden(jobId, spanId, status, jetzt, attributes) {
      const set: Record<string, unknown> = { 'trace.spans.$[s].endedAt': jetzt, 'trace.spans.$[s].status': status }
      if (attributes !== undefined) set['trace.spans.$[s].attributes'] = attributes
      await (await jobsSammlung()).updateOne(
        { jobId },
        { $set: set },
        { arrayFilters: [{ 's.spanId': spanId, 's.endedAt': { $exists: false } }] } as unknown as UpdateOptions,
      )
    },
    async ereignisAnhaengen(jobId, ereignis) {
      const col = await jobsSammlung()
      let spanId = ereignis.spanId
      if (!spanId) {
        const doc = await col.findOne({ jobId }, { projection: { 'trace.currentSpanId': 1 } })
        const cur = (doc as unknown as { trace?: { currentSpanId?: string } } | null)?.trace?.currentSpanId || undefined
        if (cur) spanId = cur
      }
      const { eventId, ts, name, level, message, attributes } = ereignis
      await col.updateOne(
        { jobId },
        {
          $push: { 'trace.events': { eventId, ts, spanId, name, level, message, attributes } },
          $set: { updatedAt: ts, ...(spanId ? { 'trace.currentSpanId': spanId } : {}) },
        },
      )
    },
  }
}
