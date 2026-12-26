/**
 * Contract-Test `wizard_sessions` (Erfassungs-Assistent, Welle P3): dieselben
 * Faelle ueber die Fassade `wizard-session-repo`, gegen MongoDB (Attrappe) und
 * PostgreSQL (PGlite, optional Server).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))
import '../db/mongo-attrappe-p3'

import {
  appendWizardEvent, createWizardSession, findWizardSessionByJobId, getWizardSessionById,
  listWizardSessionsByUser, setWizardSessionStatus, sitzungen,
} from '@/lib/repositories/wizard-session-repo'
import { durchlaeufeZuQuellen } from '@/lib/quelle-loeschen/durchlaeufe'
import type { WizardSessionEvent } from '@/types/wizard-session'
import { vertragsTreiber } from './vertrag-treiber'

const START = { templateId: 'vorlage-1', typeId: 'event', libraryId: 'lib-1', initialStepIndex: 0 }
const ereignis = (eventId: string, extra: Partial<WizardSessionEvent> = {}): WizardSessionEvent =>
  ({ eventId, timestamp: new Date('2026-12-06T10:00:00.000Z'), eventType: 'step_changed', ...extra }) as WizardSessionEvent

describe.each(vertragsTreiber(['wizard_sessions']))('wizard_sessions: $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(() => treiber.leeren())

  it('findet Durchlaeufe ueber Datei, Twin oder Auftrag und entfernt nur sie, nur in dieser Library', async () => {
    const neu = async (event: Partial<WizardSessionEvent>, libraryId = 'lib-1') => {
      const { sessionId } = await createWizardSession({ ...START, libraryId, userId: 'user-1' })
      await appendWizardEvent({ sessionId, event: ereignis('e', event) })
      return sessionId
    }
    const datei = await neu({ fileIds: { savedItemId: 'q1' } })
    const twin = await neu({ fileIds: { transcriptFileId: 'mongo-shadow-twin:lib-1::q1::transcript::de::' } })
    const auftrag = await neu({ jobId: 'job-1' })
    const nurName = await neu({ metadata: { fileName: 'q1' }, fileIds: { savedItemId: 'q10' } })
    const fremd = await neu({ fileIds: { savedItemId: 'q1' } }, 'lib-2')
    const s = await sitzungen()
    const ids = durchlaeufeZuQuellen(await s.bezuege('lib-1'), ['q1'], ['job-1'])
    expect(ids.sort()).toEqual([datei, twin, auftrag].sort())
    expect(await s.entfernen('lib-1', [...ids, fremd])).toBe(3)
    expect(await getWizardSessionById(datei)).toBeNull()
    expect([(await getWizardSessionById(nurName))?.sessionId, (await getWizardSessionById(fremd))?.sessionId]).toEqual([nurName, fremd])
  })

  it('legt eine Sitzung an und liest sie unveraendert zurueck', async () => {
    const s = await createWizardSession({ ...START, userId: 'user-1', initialMode: 'form' })
    expect(s.sessionId).toMatch(/^user-1-vorlage-1-\d+-[0-9a-f]{16}$/)
    expect(await getWizardSessionById(s.sessionId)).toEqual(s)
    expect(await getWizardSessionById('gibt-es-nicht')).toBeNull()
  })

  it('haengt Ereignisse an, fuehrt Fehler mit und nimmt jeden Job nur einmal auf', async () => {
    const s = await createWizardSession({ ...START, sessionIdAnon: 'anon-1' })
    const fehler = { code: 'E1', message: 'kaputt' }
    await appendWizardEvent({ sessionId: s.sessionId, event: ereignis('e1', { jobId: 'job-1' }) })
    await appendWizardEvent({ sessionId: s.sessionId, event: ereignis('e2', { jobId: 'job-1', error: fehler }) })
    await appendWizardEvent({ sessionId: s.sessionId, event: ereignis('e3', { jobId: 'job-2' }) })
    const gelesen = (await getWizardSessionById(s.sessionId))!
    expect(gelesen.events.map((e) => e.eventId)).toEqual(['e1', 'e2', 'e3'])
    expect(gelesen.events[0]).toEqual(ereignis('e1', { jobId: 'job-1' }))
    expect(gelesen.jobIds).toEqual(['job-1', 'job-2'])
    expect(gelesen.errors).toEqual([{ timestamp: ereignis('x').timestamp, eventId: 'e2', error: fehler }])
    expect(gelesen.lastActivityAt.getTime()).toBeGreaterThanOrEqual(s.lastActivityAt.getTime())
    expect((await findWizardSessionByJobId('job-2'))?.sessionId).toBe(s.sessionId)
    expect(await findWizardSessionByJobId('job-9')).toBeNull()
  })

  it('setzt Status und Endstand; abgeschlossen bekommt completedAt, Fehler gehen in den Stapel', async () => {
    const s = await createWizardSession({ ...START, userId: 'user-1' })
    await setWizardSessionStatus({ sessionId: s.sessionId, status: 'error', error: { code: 'F', message: 'Abbruch' } })
    let gelesen = (await getWizardSessionById(s.sessionId))!
    expect(gelesen.status).toBe('error')
    expect(gelesen.completedAt).toBeUndefined()
    expect(gelesen.errors).toEqual([{ timestamp: expect.any(Date), eventId: expect.stringMatching(/^finalize-\d+$/), error: { code: 'F', message: 'Abbruch' } }])

    await setWizardSessionStatus({
      sessionId: s.sessionId, status: 'completed', finalStepIndex: 4,
      finalFileIds: { savedItemId: 'item-1' }, finalFilePaths: { savedPath: 'a/b.md' },
    })
    gelesen = (await getWizardSessionById(s.sessionId))!
    expect(gelesen).toMatchObject({ status: 'completed', finalStepIndex: 4, finalFileIds: { savedItemId: 'item-1' }, finalFilePaths: { savedPath: 'a/b.md' } })
    expect(gelesen.completedAt).toBeInstanceOf(Date)
    expect(gelesen.errors).toHaveLength(1)
  })

  it('listet die Sitzungen einer Person, juengste zuerst, nur mit Kurzfeldern', async () => {
    const a = await createWizardSession({ ...START, userId: 'user-1' })
    await new Promise((r) => setTimeout(r, 5))
    const b = await createWizardSession({ ...START, userId: 'user-1', templateId: 'vorlage-2' })
    await createWizardSession({ ...START, userId: 'user-2' })
    await createWizardSession({ ...START, sessionIdAnon: 'anon-1' })
    const liste = await listWizardSessionsByUser({ userId: 'user-1' })
    expect(liste.map((s) => s.sessionId)).toEqual([b.sessionId, a.sessionId])
    expect(liste[1]).toEqual({
      sessionId: a.sessionId, templateId: 'vorlage-1', typeId: 'event', libraryId: 'lib-1', status: 'active',
      startedAt: a.startedAt, lastActivityAt: a.lastActivityAt,
    })
    expect(await listWizardSessionsByUser({ userId: 'user-1', limit: 1 })).toHaveLength(1)
    expect((await listWizardSessionsByUser({ sessionIdAnon: 'anon-1' })).length).toBe(1)
    expect(await listWizardSessionsByUser({})).toEqual([])
  })
})
