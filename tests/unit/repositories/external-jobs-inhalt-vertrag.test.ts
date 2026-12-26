/**
 * Contract-Test: Inhalte eines Auftrags entfernen (bewusstes Loeschen einer
 * Quelle), gegen MongoDB (Attrappe) und PostgreSQL (PGlite). Der Text steht in
 * jedem Feld, das ihn halten kann; danach darf er nirgends mehr vorkommen.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe-p4')).mongoServiceAttrappeP4())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))

import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { entferneAuftragsInhalt, findeAuftraegeZuQuellen, findeQuellenMitAuftragsInhalt } from '@/lib/repositories/external-jobs-wartung-repo'
import type { ExternalJob } from '@/types/external-job'
import { auftrag, ohneId, p4Treiber, traceVon, uhr, zeitlupe } from './external-jobs-fixtures'

const repo = new ExternalJobsRepository()
const GEHEIM = 'Privater Satz'
const quelle = (jobId: string, itemId: string, mehr: Partial<ExternalJob> = {}) =>
  auftrag(jobId, { correlation: { jobId, libraryId: mehr.libraryId ?? 'lib-a', source: { itemId, name: 'Gespräch.m4a' } }, ...mehr })

async function mitInhalt(jobId: string, itemId: string) {
  await repo.create({ ...quelle(jobId, itemId, { status: 'running' }), altesFeld: GEHEIM } as Parameters<typeof repo.create>[0])
  await repo.initializeTrace(jobId)
  await repo.traceStartSpan(jobId, { spanId: 'extract', name: 'extract', attributes: { text: GEHEIM } })
  await repo.traceAddEvent(jobId, { spanId: 'extract', name: 'callback_received', message: GEHEIM, attributes: { vorschau: GEHEIM } })
  await repo.appendLog(jobId, { message: `${GEHEIM} im alten Log` })
  await repo.pushLog(jobId, { phase: 'x', message: GEHEIM })
  await repo.appendMeta(jobId, { summary: GEHEIM }, 'template_transform')
  await repo.updateStep(jobId, 'extract_pdf', { status: 'completed', details: { skipped: true, text: GEHEIM } })
  await repo.updateStep(jobId, 'transform_template', { status: 'failed', error: { message: GEHEIM, code: 'x1', details: { roh: GEHEIM } } })
  await repo.setResult(jobId, { extracted_text: GEHEIM }, { savedItemId: 'twin-1' })
  await repo.setStatus(jobId, 'failed', { error: { code: 'template_failed', message: GEHEIM, details: { roh: GEHEIM } } })
}

describe.each(p4Treiber())('external_jobs (Inhalt entfernen): $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(async () => { await treiber.leeren(); zeitlupe(); uhr(0) })
  afterEach(() => { vi.useRealTimers() })

  it('findet Auftraege genau dieser Quellen und Library, aller Personen', async () => {
    await repo.create(quelle('j1', 'q1'))
    await repo.create(quelle('j2', 'q1', { userEmail: 'andere@example.org', status: 'completed' }))
    await repo.create(quelle('j3', 'q2'))
    await repo.create(quelle('j4', 'q1', { libraryId: 'lib-b' }))
    const treffer = await findeAuftraegeZuQuellen('lib-a', ['q1', 'fehlt'])
    expect(treffer.sort((a, b) => a.jobId.localeCompare(b.jobId))).toEqual([
      { jobId: 'j1', status: 'queued', sourceId: 'q1', name: 'Gespräch.m4a' },
      { jobId: 'j2', status: 'completed', sourceId: 'q1', name: 'Gespräch.m4a' },
    ])
    expect(await findeAuftraegeZuQuellen('lib-a', [])).toEqual([])
  })

  it('nimmt den Text aus jedem Feld; Person, Zeiten, Status, Schritte und Einstellungen bleiben', async () => {
    await mitInhalt('j1', 'q1')
    await mitInhalt('j2', 'q2')
    const vorher = await repo.get('j1')
    const andere = ohneId(await repo.get('j2'))
    expect(JSON.stringify(vorher)).toContain(GEHEIM)
    uhr(5)
    expect(await entferneAuftragsInhalt('j1')).toBe('entfernt')

    const job = ohneId(await repo.get('j1')) as ExternalJob
    expect(JSON.stringify(job)).not.toContain(GEHEIM)
    const { userEmail, createdAt, updatedAt, correlation, parameters, result, job_type, operation } = vorher as ExternalJob
    expect(job).toMatchObject({ userEmail, createdAt, updatedAt, correlation, parameters, result, job_type, operation, status: 'failed' })
    expect(job.error).toEqual({ code: 'template_failed', message: 'Inhalt mit der Quelle gelöscht' })
    expect(job.steps?.map((s) => [s.name, s.status])).toEqual([['extract_pdf', 'completed'], ['transform_template', 'failed']])
    expect(job.steps?.[0].details).toEqual({ skipped: true })
    expect(traceVon(job).events?.map((e) => e.name)).toContain('callback_received')
    for (const feld of ['payload', 'cumulativeMeta', 'metaHistory', 'logs', 'altesFeld']) expect(job).not.toHaveProperty(feld)

    expect(ohneId(await repo.get('j2'))).toEqual(andere)
    expect(await entferneAuftragsInhalt('j1')).toBe('nichts-da')
    expect(await entferneAuftragsInhalt('fehlt')).toBe('nichts-da')
  })

  it('nennt je Quelle einmal, wo beendete Auftraege noch Text halten; bereinigte und wartende nicht', async () => {
    await mitInhalt('j1', 'q1')
    await mitInhalt('j2', 'q1')
    await mitInhalt('j3', 'q2')
    await repo.create({ ...quelle('j4', 'q3'), payload: { extracted_text: GEHEIM } })
    await repo.create(quelle('j5', 'q4', { status: 'completed' }))
    const ids = async (lib = 'lib-a') => (await findeQuellenMitAuftragsInhalt(lib)).map((q) => q.sourceId).sort()
    expect(await ids()).toEqual(['q1', 'q2'])
    expect((await findeQuellenMitAuftragsInhalt('lib-a'))[0]).toMatchObject({ name: 'Gespräch.m4a', zuletzt: expect.any(Date) })
    expect(await ids('lib-b')).toEqual([])
    await entferneAuftragsInhalt('j3')
    expect(await ids()).toEqual(['q1'])
  })

  it.each(['queued', 'running'] as const)('%s: bleibt unveraendert', async (status) => {
    await repo.create({ ...quelle('j1', 'q1', { status }), payload: { extracted_text: GEHEIM } })
    const vorher = await repo.get('j1')
    expect(await entferneAuftragsInhalt('j1')).toBe('aktiv')
    expect(await repo.get('j1')).toEqual(vorher)
  })
})
