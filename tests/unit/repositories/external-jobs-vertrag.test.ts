/**
 * Contract-Test `external_jobs`, Schreiben (Welle P4): dieselben Faelle ueber die
 * Fassade `ExternalJobsRepository`, gegen MongoDB (Attrappe) und PostgreSQL
 * (PGlite, optional Server). Siehe `external-jobs-fixtures.ts`.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe-p4')).mongoServiceAttrappeP4())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))

import { neueStartLock } from '@/lib/external-jobs/start-lock'
import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { auftrag, ohneId, p4Treiber, traceVon, uhr, zeitlupe } from './external-jobs-fixtures'

const repo = new ExternalJobsRepository()

describe.each(p4Treiber())('external_jobs (Schreiben): $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(async () => { await treiber.leeren(); zeitlupe(); uhr(0) })
  afterEach(() => { vi.useRealTimers() })

  it('legt an und liest unveraendert zurueck, mit Pool, Zeitstempeln und Datum in Schritten', async () => {
    const start = new Date(Date.UTC(2026, 11, 6, 9, 0))
    const neu = auftrag('j1', { steps: [{ name: 'extract_pdf', status: 'pending', startedAt: start }] })
    await repo.create(structuredClone(neu))
    const gelesen = ohneId(await repo.get('j1'))
    expect(gelesen).toEqual({ ...neu, workerPoolId: 'default', createdAt: uhr(0), updatedAt: uhr(0) })
    expect(gelesen?.steps?.[0].startedAt).toBeInstanceOf(Date)
    expect(await repo.get('fehlt')).toBeNull()
    await expect(repo.create(auftrag('j1'))).rejects.toThrow()
  })

  it('setzt den Status, raeumt bei completed den Fehler weg und prueft den erwarteten Status', async () => {
    await repo.create(auftrag('j1'))
    uhr(1)
    expect(await repo.setStatus('j1', 'failed', { error: { code: 'x', message: 'kaputt' } })).toBe(true)
    expect((await repo.get('j1'))?.error).toEqual({ code: 'x', message: 'kaputt' })
    uhr(2)
    expect(await repo.setStatusIf('j1', 'queued', 'running')).toBe(false)
    expect(await repo.setStatusIf('j1', 'failed', 'completed')).toBe(true)
    const job = await repo.get('j1')
    expect(job?.status).toBe('completed')
    expect(job).not.toHaveProperty('error')
    expect(job?.updatedAt).toEqual(uhr(2))
    expect(await repo.setStatus('fehlt', 'failed')).toBe(false)
  })

  it('Start-Sperre: nur einmal, auch bei gleichzeitigen Aufrufen; nach failed wieder frei', async () => {
    await repo.create(auftrag('j1'))
    const lock = neueStartLock({ startRequestId: 'r1', workerId: 'w1', pid: 1 })
    const ergebnisse = await Promise.all([
      repo.acquireStartLock('j1', lock, 'prozess-a'),
      repo.acquireStartLock('j1', lock, 'prozess-b'),
    ])
    expect(ergebnisse.sort()).toEqual(['acquired', 'held'])
    const job = await repo.get('j1')
    expect(job?.status).toBe('running')
    expect(job?.startLock).toEqual(lock)
    expect(['prozess-a', 'prozess-b']).toContain(job?.workerId)
    expect(job?.claimedAt).toEqual(uhr(0))
    await repo.setStatus('j1', 'failed')
    expect(await repo.acquireStartLock('j1', lock, 'prozess-c')).toBe('acquired')
    expect((await repo.get('j1'))?.workerId).toBe('prozess-c')
  })

  it('Neuversuch nach Dispatch-Fehler zaehlt hoch und gibt beim Grenzwert auf', async () => {
    await repo.create(auftrag('j1', { status: 'running' }))
    await repo.initializeTrace('j1')
    expect(await repo.requeueAfterStartFailure('j1', 'Zeitablauf', { maxAttempts: 2 }))
      .toEqual({ requeued: true, attempts: 1, finalStatus: 'queued' })
    expect((await repo.get('j1'))?.status).toBe('queued')
    expect(await repo.requeueAfterStartFailure('j1', 'Zeitablauf', { maxAttempts: 2 }))
      .toEqual({ requeued: false, attempts: 2, finalStatus: 'failed' })
    const job = await repo.get('j1')
    expect(job?.error?.code).toBe('worker_start_giveup')
    expect(traceVon(job).events?.map((e) => e.name)).toEqual(['worker_start_requeued', 'worker_start_giveup'])
  })

  it('Neustart reiht nur nicht laufende Auftraege ein und raeumt Fehler und Prozess weg', async () => {
    await repo.create(auftrag('j1', { status: 'running' }))
    expect(await repo.requeueForRestart('j1')).toBe(false)
    await repo.setStatus('j1', 'failed', { error: { code: 'x', message: 'y' }, processId: 'p1', workerStartAttempts: 3 })
    expect(await repo.requeueForRestart('j1')).toBe(true)
    const job = await repo.get('j1')
    expect(job).toMatchObject({ status: 'queued', workerStartAttempts: 0 })
    expect(job).not.toHaveProperty('error')
    expect(job).not.toHaveProperty('processId')
  })

  it('Schritte: Statuswechsel einmal, mit Spans und Ereignissen; unberuehrte Auftraege scheitern', async () => {
    await repo.create(auftrag('j1', { status: 'running' }))
    await repo.initializeTrace('j1')
    expect(await repo.setFailedIfUntouched('j2', { code: 'x', message: 'y' })).toBe(false)
    await repo.updateStep('j1', 'extract_pdf', { status: 'running' })
    await repo.updateStep('j1', 'extract_pdf', { status: 'running' })
    expect(await repo.setFailedIfUntouched('j1', { code: 'feed', message: 'abgerissen' })).toBe(false)
    uhr(3)
    await repo.updateStep('j1', 'extract_pdf', { status: 'completed', details: { source: 'cache' } })
    const job = await repo.get('j1')
    expect(job?.steps?.map((s) => s.status)).toEqual(['completed', 'pending'])
    const trace = traceVon(job)
    expect(trace.currentSpanId).toBe('extract')
    expect(trace.events?.map((e) => e.name)).toEqual(['step_running', 'step_completed'])
    expect(trace.spans?.find((s) => s.spanId === 'extract')).toMatchObject({ status: 'completed', endedAt: uhr(3), attributes: {} })

    await repo.create(auftrag('j2', { status: 'running' }))
    expect(await repo.setFailedIfUntouched('j2', { code: 'feed', message: 'abgerissen' })).toBe(true)
    expect((await repo.get('j2'))?.status).toBe('failed')
  })

  it('Parameter, Secretary-Zeiten, Meta und Log werden gemischt und angehaengt', async () => {
    await repo.create(auftrag('j1'))
    await repo.mergeParameters('j1', { modell: 'm1' })
    await repo.setSecretaryTiming('j1', { first_byte_ms: 10 })
    expect(await repo.setSecretaryTimingIfMissing('j1', { first_byte_ms: 99 }, 'first_byte_ms')).toBe(false)
    expect(await repo.setSecretaryTimingIfMissing('j1', { done_ms: 50 }, 'done_ms')).toBe(true)
    await repo.appendMeta('j1', { titel: 'A' }, 'extract')
    await repo.appendMeta('j1', { seiten: 3 }, 'template')
    await repo.pushLog('j1', { phase: 'golden', progress: 50 })
    const job = await repo.get('j1')
    expect(job?.parameters).toEqual({ sprache: 'de', modell: 'm1', timings: { secretary: { first_byte_ms: 10, done_ms: 50 } } })
    expect(job?.cumulativeMeta).toEqual({ titel: 'A', seiten: 3 })
    expect(job?.metaHistory?.map((m) => m.source)).toEqual(['extract', 'template'])
    expect(job?.logs).toEqual([{ timestamp: uhr(0), phase: 'golden', progress: 50 }])
  })

  it('Trace: Span beenden ohne Span-Liste wirft wie MongoDB; Ereignis folgt dem aktuellen Span', async () => {
    await repo.create(auftrag('j1'))
    await expect(repo.traceEndSpan('j1', 'job', 'completed')).rejects.toThrow()
    await repo.initializeTrace('j1')
    await repo.traceStartSpan('j1', { spanId: 'template', parentSpanId: 'job', name: 'template' })
    await repo.traceAddEvent('j1', { spanId: 'template', name: 'a' })
    await repo.traceAddEvent('j1', { name: 'b' })
    await repo.setStatus('j1', 'completed')
    const trace = traceVon(await repo.get('j1'))
    expect(trace.events?.map((e) => [e.name, e.spanId])).toEqual([['a', 'template'], ['b', 'template']])
    expect(trace.spans?.find((s) => s.spanId === 'job')?.status).toBe('completed')
    expect(await repo.delete('j1')).toBe(true)
    expect(await repo.delete('j1')).toBe(false)
  })
})
