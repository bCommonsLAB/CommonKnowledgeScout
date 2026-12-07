/**
 * @fileoverview Domaene `external_jobs` in MongoDB (Welle P4), Lesen.
 * Abfragen unveraendert aus `src/lib/external-jobs-repository.ts` vor der Welle.
 */

import 'server-only'
import { workerPoolMongoMatch } from '@/lib/env'
import type { ExternalJob } from '@/types/external-job'
import { jobsSammlung } from './external-jobs-mongo-sammlung'
import type { JobLeseSpeicher, JobZaehlFilter, NeuesterJobSuche } from './external-jobs-speicher'

function zaehlMatch(userEmail: string, filter: JobZaehlFilter, pool: string, status?: 'queued'): Record<string, unknown> {
  const match: Record<string, unknown> = { userEmail, ...(status ? { status } : {}), ...workerPoolMongoMatch(pool) }
  if (filter.libraryId) match['libraryId'] = filter.libraryId
  if (filter.batchId) match['correlation.batchId'] = filter.batchId
  if (filter.batchName) match['correlation.batchName'] = filter.batchName
  return match
}

function neuesterFilter(userEmail: string, suche: NeuesterJobSuche, pool: string): Record<string, unknown> {
  const poolMatch = workerPoolMongoMatch(pool)
  switch (suche.nach) {
    case 'quelle-id':
      return { userEmail, libraryId: suche.libraryId, 'correlation.source.itemId': suche.itemId, ...poolMatch }
    case 'quelle-name':
      return { userEmail, libraryId: suche.libraryId, 'correlation.source.name': suche.name, ...poolMatch }
    case 'ergebnis-id':
      return { userEmail, 'result.savedItemId': suche.itemId, ...poolMatch }
    case 'datei-id':
      // Pool-Match kann selbst $or sein — nicht mit der Datei-$or auf Root-Ebene mischen
      return {
        userEmail,
        libraryId: suche.libraryId,
        $and: [poolMatch, { $or: [{ 'correlation.source.itemId': suche.fileId }, { 'result.savedItemId': suche.fileId }] }],
      }
    default: {
      const unbekannt: never = suche
      throw new Error(`Unbekannte Auftragssuche: ${JSON.stringify(unbekannt)}`)
    }
  }
}

export function mongoJobsLesen(): JobLeseSpeicher {
  return {
    async holen(jobId) {
      return (await jobsSammlung()).findOne({ jobId })
    },
    async aktiveFinden(libraryId, jobType, pool) {
      return (await jobsSammlung())
        .find({ libraryId, job_type: jobType, status: { $in: ['queued', 'running'] }, ...workerPoolMongoMatch(pool) })
        .toArray()
    },
    async liste(userEmail, optionen, seite, pool) {
      const col = await jobsSammlung()
      const filter: Record<string, unknown> = { userEmail }
      if (optionen.libraryId) filter['libraryId'] = optionen.libraryId
      if (optionen.batchId) filter['correlation.batchId'] = optionen.batchId
      if (optionen.batchName) filter['correlation.batchName'] = optionen.batchName
      if (optionen.status) filter['status'] = { $in: optionen.status }
      const poolMatch = workerPoolMongoMatch(pool)
      if (optionen.q) {
        const rx = new RegExp(optionen.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
        // $and: Pool-Match und Textsuche dürfen nicht zwei Top-Level-$or verdrängen
        filter['$and'] = [
          poolMatch,
          { $or: [{ 'correlation.source.name': rx }, { 'correlation.source.itemId': rx }, { jobId: rx }] },
        ]
      } else {
        Object.assign(filter, poolMatch)
      }
      const cursor = col.find(filter).sort({ updatedAt: -1 }).skip(seite.skip).limit(seite.limit)
      const [items, total] = await Promise.all([cursor.toArray(), col.countDocuments(filter)])
      return { items, total }
    },
    async neuester(userEmail, suche, pool) {
      return (await jobsSammlung()).find(neuesterFilter(userEmail, suche, pool)).sort({ updatedAt: -1 }).limit(1).next()
    },
    async batchNamen(userEmail, libraryId, pool) {
      const match: Record<string, unknown> = {
        userEmail,
        'correlation.batchName': { $type: 'string', $ne: '' },
        ...workerPoolMongoMatch(pool),
      }
      if (libraryId) match['libraryId'] = libraryId
      const rows = await (await jobsSammlung())
        .aggregate<{ _id: string }>([{ $match: match }, { $group: { _id: '$correlation.batchName' } }, { $sort: { _id: 1 } }])
        .toArray()
      return rows.map((r) => r._id).filter((v): v is string => typeof v === 'string' && v.length > 0)
    },
    async zaehleNachStatus(userEmail, filter, pool) {
      const rows = await (await jobsSammlung())
        .aggregate<{ _id: string; count: number }>([
          { $match: zaehlMatch(userEmail, filter, pool) },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ])
        .toArray()
      return Object.fromEntries(rows.map((r) => [r._id, r.count]))
    },
    async aeltesteWartende(userEmail, filter, pool) {
      const doc = await (await jobsSammlung())
        .find(zaehlMatch(userEmail, filter, pool, 'queued'))
        .sort({ updatedAt: 1 })
        .limit(1)
        .project<Pick<ExternalJob, 'updatedAt'>>({ updatedAt: 1 })
        .next()
      const raw: unknown = doc?.updatedAt
      if (!raw) return null
      if (raw instanceof Date) return raw
      if (typeof raw === 'string' || typeof raw === 'number') return new Date(raw)
      return null
    },
  }
}
