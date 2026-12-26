/**
 * @fileoverview Wizard Sessions Repository (Erfassungs-Assistent)
 *
 * Fassade der Domaene `wizard_sessions` (Welle P3, Plan `library-lebenszyklus`
 * §11.7); lag bis P3 als `src/lib/wizard-session-repository.ts` neben dem
 * Repo-Ordner. Die Daten liegen je nach `KS_DB_MODE` in MongoDB oder
 * PostgreSQL/PGlite; Schnittstelle in `wizard-session-speicher.ts`.
 *
 * DSGVO:
 * - Keine E-Mail-Adressen speichern
 * - Keine Klartext-Inhalte (z.B. Markdown) speichern
 *
 * Events werden append-only geloggt.
 */

import 'server-only'
import crypto from 'crypto'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import type {
  CreateWizardSessionInput,
  WizardSession,
  WizardSessionEvent,
  WizardSessionError,
} from '@/types/wizard-session'
import { mongoWizardSitzungen } from './wizard-session-mongo'
import type { WizardSitzungenSpeicher, WizardSitzungKurz } from './wizard-session-speicher'
import { sqlWizardSitzungen } from './wizard-session-sql'

export function sitzungen(): Promise<WizardSitzungenSpeicher> {
  return waehleUmsetzung({ mongodb: mongoWizardSitzungen, postgres: sqlWizardSitzungen })
}

function randomShortId(): string {
  return crypto.randomBytes(8).toString('hex')
}

export function createWizardSessionId(args: {
  templateId: string
  userId?: string
  sessionIdAnon?: string
  nowMs?: number
}): string {
  const base = (args.userId && args.userId.trim().length > 0)
    ? args.userId
    : (args.sessionIdAnon && args.sessionIdAnon.trim().length > 0)
      ? args.sessionIdAnon
      : 'unknown'
  const ts = String(typeof args.nowMs === 'number' ? args.nowMs : Date.now())
  return `${base}-${args.templateId}-${ts}-${randomShortId()}`
}

export async function createWizardSession(input: CreateWizardSessionInput): Promise<WizardSession> {
  const sessionId = createWizardSessionId({
    templateId: input.templateId,
    userId: input.userId,
    sessionIdAnon: input.sessionIdAnon,
  })
  const now = new Date()
  const doc: WizardSession = {
    sessionId,
    userId: input.userId,
    sessionIdAnon: input.sessionIdAnon,
    templateId: input.templateId,
    typeId: input.typeId,
    libraryId: input.libraryId,
    status: 'active',
    initialMode: input.initialMode,
    initialStepIndex: input.initialStepIndex,
    jobIds: [],
    events: [],
    startedAt: now,
    lastActivityAt: now,
    errors: [],
  }
  await (await sitzungen()).anlegen(doc)
  return doc
}

export async function appendWizardEvent(args: { sessionId: string; event: WizardSessionEvent }): Promise<void> {
  await (await sitzungen()).ereignisAnhaengen(args.sessionId, args.event, new Date())
}

export async function setWizardSessionStatus(args: {
  sessionId: string
  status: WizardSession['status']
  finalStepIndex?: number
  finalFileIds?: WizardSession['finalFileIds']
  finalFilePaths?: WizardSession['finalFilePaths']
  error?: WizardSessionError
}): Promise<void> {
  const now = new Date()
  await (await sitzungen()).statusSetzen(args.sessionId, {
    status: args.status,
    finalStepIndex: args.finalStepIndex,
    finalFileIds: args.finalFileIds,
    finalFilePaths: args.finalFilePaths,
    ...(args.status === 'completed' ? { completedAt: now } : {}),
    // Optional: zentraler Fehlerstack (ohne PII)
    ...(args.error ? { fehler: { timestamp: now, eventId: `finalize-${now.getTime()}`, error: args.error } } : {}),
  }, now)
}

export async function getWizardSessionById(sessionId: string): Promise<WizardSession | null> {
  return (await sitzungen()).lesen(sessionId)
}

export async function listWizardSessionsByUser(args: {
  userId?: string
  sessionIdAnon?: string
  limit?: number
}): Promise<WizardSitzungKurz[]> {
  const limit = Math.max(1, Math.min(50, args.limit ?? 20))
  const person =
    args.userId && args.userId.trim().length > 0
      ? { userId: args.userId }
      : args.sessionIdAnon && args.sessionIdAnon.trim().length > 0
        ? { sessionIdAnon: args.sessionIdAnon }
        : null
  if (!person) return []
  return (await sitzungen()).liste(person, limit)
}

export async function findWizardSessionByJobId(jobId: string): Promise<WizardSession | null> {
  return (await sitzungen()).zumJob(jobId)
}
