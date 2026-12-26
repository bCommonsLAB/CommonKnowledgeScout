/**
 * @fileoverview Domaene `wizard_sessions` in PostgreSQL/PGlite (Welle P3).
 * Schnittstelle in `wizard-session-speicher.ts`, Tabelle in
 * `src/lib/db/schema/perspektiven-assistent.ts`.
 *
 * Ereignisse und Fehler liegen als JSON in `daten` (Zeit als ISO-Text) und
 * kommen mit `Date` zurueck. Ein Ereignis haengt sich in einem einzigen
 * UPDATE an (wie `$push`/`$addToSet` in MongoDB).
 */

import 'server-only'
import { and, desc, eq, inArray, sql, type SQL } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { wizardSessions } from '@/lib/db/schema'
import type { WizardSession, WizardSessionEvent } from '@/types/wizard-session'
import type { WizardFehler, WizardSitzungenSpeicher } from './wizard-session-speicher'

type Zeile = typeof wizardSessions.$inferSelect
type Daten = Omit<WizardSession, 'sessionId' | 'userId' | 'sessionIdAnon' | 'templateId' | 'libraryId' | 'status' | 'jobIds' | 'startedAt' | 'lastActivityAt' | 'completedAt'>
interface MitZeit { timestamp: string | Date }

const t = wizardSessions
const mitDatum = <T extends MitZeit>(e: T) => ({ ...e, timestamp: new Date(e.timestamp) })

function alsSitzung(z: Zeile): WizardSession {
  const d = z.daten as Daten
  const sitzung: WizardSession = {
    ...d, sessionId: z.sessionId, templateId: z.templateId, libraryId: z.libraryId, status: z.status as WizardSession['status'],
    jobIds: z.jobIds, events: (d.events ?? []).map(mitDatum), startedAt: z.startedAt, lastActivityAt: z.lastActivityAt,
  }
  if (d.errors) sitzung.errors = d.errors.map(mitDatum)
  if (z.userId !== null) sitzung.userId = z.userId
  if (z.sessionIdAnon !== null) sitzung.sessionIdAnon = z.sessionIdAnon
  if (z.completedAt !== null) sitzung.completedAt = z.completedAt
  return sitzung
}

/** `daten.<feld>` um einen Eintrag am Ende verlaengert. */
function anhaengen(daten: SQL, feld: 'events' | 'errors', eintrag: WizardSessionEvent | WizardFehler) {
  return sql`jsonb_set(${daten}, ${`{${feld}}`}::text[], coalesce(${t.daten}->${feld}, '[]'::jsonb) || ${JSON.stringify([eintrag])}::jsonb)`
}

export function sqlWizardSitzungen(db: Datenbank): WizardSitzungenSpeicher {
  return {
    async anlegen(s) {
      const { sessionId, userId, sessionIdAnon, templateId, libraryId, status, jobIds, startedAt, lastActivityAt, completedAt, ...daten } = s
      await db.insert(t).values({
        sessionId, userId: userId ?? null, sessionIdAnon: sessionIdAnon ?? null, templateId, libraryId, status,
        jobIds, startedAt, lastActivityAt, completedAt: completedAt ?? null, daten,
      })
    },
    async ereignisAnhaengen(sessionId, event, jetzt) {
      let daten = anhaengen(sql`${t.daten}`, 'events', event)
      if (event.error) daten = anhaengen(daten, 'errors', { timestamp: event.timestamp, eventId: event.eventId, error: event.error })
      const jobIds = event.jobId
        ? sql`case when ${event.jobId} = any(${t.jobIds}) then ${t.jobIds} else array_append(${t.jobIds}, ${event.jobId}) end`
        : sql`${t.jobIds}`
      await db.update(t).set({ daten, jobIds, lastActivityAt: jetzt }).where(eq(t.sessionId, sessionId))
    },
    async statusSetzen(sessionId, a, jetzt) {
      const felder: Partial<Daten> = {}
      if (typeof a.finalStepIndex === 'number') felder.finalStepIndex = a.finalStepIndex
      if (a.finalFileIds) felder.finalFileIds = a.finalFileIds
      if (a.finalFilePaths) felder.finalFilePaths = a.finalFilePaths
      let daten = sql`${t.daten} || ${JSON.stringify(felder)}::jsonb`
      if (a.fehler) daten = anhaengen(daten, 'errors', a.fehler)
      await db.update(t)
        .set({ status: a.status, lastActivityAt: jetzt, daten, ...(a.completedAt ? { completedAt: a.completedAt } : {}) })
        .where(eq(t.sessionId, sessionId))
    },
    async lesen(sessionId) {
      const [z] = await db.select().from(t).where(eq(t.sessionId, sessionId))
      return z ? alsSitzung(z) : null
    },
    async liste(person, limit) {
      const wer = 'userId' in person ? eq(t.userId, person.userId) : eq(t.sessionIdAnon, person.sessionIdAnon)
      const zeilen = await db.select().from(t).where(wer).orderBy(desc(t.startedAt), t.sessionId).limit(limit)
      return zeilen.map(alsSitzung).map(({ sessionId, templateId, typeId, libraryId, status, startedAt, lastActivityAt, completedAt }) =>
        ({ sessionId, templateId, typeId, libraryId, status, startedAt, lastActivityAt, ...(completedAt ? { completedAt } : {}) }))
    },
    async zumJob(jobId) {
      const [z] = await db.select().from(t).where(sql`${jobId} = any(${t.jobIds})`).orderBy(t.startedAt).limit(1)
      return z ? alsSitzung(z) : null
    },
    async bezuege(libraryId) {
      return (await db.select().from(t).where(eq(t.libraryId, libraryId))).map(alsSitzung)
    },
    async entfernen(libraryId, sessionIds) {
      return (await db.delete(t).where(and(eq(t.libraryId, libraryId), inArray(t.sessionId, sessionIds))).returning({ sessionId: t.sessionId })).length
    },
  }
}
