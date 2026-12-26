/**
 * @fileoverview Domaene `wizard_sessions` in MongoDB (Server), Welle P3.
 *
 * Schnittstelle in `wizard-session-speicher.ts`, Fassade `wizard-session-repo.ts`.
 * Updates unveraendert aus dem frueheren `src/lib/wizard-session-repository.ts`:
 * - Eine Wizard-Sitzung = ein Dokument in `wizard_sessions`
 * - Events werden append-only geloggt
 */

import 'server-only'
import { getCollection } from '@/lib/mongodb-service'
import type { Collection, WithId } from 'mongodb'
import type { WizardSession } from '@/types/wizard-session'
import type { WizardSitzungenSpeicher } from './wizard-session-speicher'

const COLLECTION_NAME = 'wizard_sessions'

let ensuredIndexes = false

async function getWizardSessionsCollection(): Promise<Collection<WizardSession>> {
  const col = await getCollection<WizardSession>(COLLECTION_NAME)
  if (ensuredIndexes) return col

  // Indizes nur einmal (best effort)
  try {
    await Promise.all([
      col.createIndex({ sessionId: 1 }, { unique: true, name: 'sessionId_unique' }),
      col.createIndex({ userId: 1, templateId: 1, startedAt: -1 }, { name: 'user_template_startedAt_desc' }),
      col.createIndex({ sessionIdAnon: 1, templateId: 1, startedAt: -1 }, { name: 'anon_template_startedAt_desc' }),
      col.createIndex({ jobIds: 1 }, { name: 'jobIds' }),
      col.createIndex({ status: 1, lastActivityAt: -1 }, { name: 'status_lastActivityAt_desc' }),
    ])
  } catch {
    // ignore
  } finally {
    ensuredIndexes = true
  }

  return col
}

/** Ohne `_id` (Leitplanke 1). */
function ohneId<T extends object>(doc: WithId<T> | null): T | null {
  if (!doc) return null
  const { _id: _ignoriert, ...rest } = doc
  return rest as T
}

export function mongoWizardSitzungen(): WizardSitzungenSpeicher {
  return {
    async anlegen(sitzung) {
      const col = await getWizardSessionsCollection()
      await col.insertOne({ ...sitzung })
    },
    async ereignisAnhaengen(sessionId, event, jetzt) {
      const col = await getWizardSessionsCollection()
      // WICHTIG:
      // - events[]: append-only via $push
      // - jobIds[]: UNIQUE via $addToSet (sonst doppelt bei job_started + job_completed)
      const update: Record<string, unknown> = {
        $push: {
          events: event,
          ...(event.error ? { errors: { timestamp: event.timestamp, eventId: event.eventId, error: event.error } } : {}),
        },
        ...(event.jobId ? { $addToSet: { jobIds: event.jobId } } : {}),
        $set: { lastActivityAt: jetzt },
      }
      await col.updateOne({ sessionId }, update as never)
    },
    async statusSetzen(sessionId, a, jetzt) {
      const col = await getWizardSessionsCollection()
      const update: Record<string, unknown> = {
        $set: {
          status: a.status,
          lastActivityAt: jetzt,
          ...(typeof a.finalStepIndex === 'number' ? { finalStepIndex: a.finalStepIndex } : {}),
          ...(a.finalFileIds ? { finalFileIds: a.finalFileIds } : {}),
          ...(a.finalFilePaths ? { finalFilePaths: a.finalFilePaths } : {}),
          ...(a.completedAt ? { completedAt: a.completedAt } : {}),
        },
      }
      // Optional: zentraler Fehlerstack (ohne PII)
      if (a.fehler) update.$push = { errors: a.fehler }
      await col.updateOne({ sessionId }, update as never)
    },
    async lesen(sessionId) {
      const col = await getWizardSessionsCollection()
      return ohneId(await col.findOne({ sessionId }))
    },
    async liste(person, limit) {
      const col = await getWizardSessionsCollection()
      const docs = await col
        .find(person, {
          projection: { sessionId: 1, templateId: 1, typeId: 1, libraryId: 1, status: 1, startedAt: 1, lastActivityAt: 1, completedAt: 1 },
          sort: { startedAt: -1 },
          limit,
        })
        .toArray()
      return docs.map((d) => ohneId(d) as WizardSession)
    },
    async zumJob(jobId) {
      const col = await getWizardSessionsCollection()
      return ohneId(await col.findOne({ jobIds: jobId }))
    },
    async bezuege(libraryId) {
      const col = await getWizardSessionsCollection()
      return col.find({ libraryId }, { projection: { _id: 0, sessionId: 1, jobIds: 1, finalFileIds: 1, 'events.fileIds': 1 } }).toArray()
    },
    async entfernen(libraryId, sessionIds) {
      return (await (await getWizardSessionsCollection()).deleteMany({ libraryId, sessionId: { $in: sessionIds } })).deletedCount
    },
  }
}
