/**
 * Contract-Test `external_jobs`, Lesen (Welle P4): Listen, Suchen und Zaehler
 * ueber die Fassade, gegen MongoDB (Attrappe) und PostgreSQL (PGlite, optional
 * Server). Siehe `external-jobs-fixtures.ts`.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe-p4')).mongoServiceAttrappeP4())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))

import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { NUTZER, auftrag, p4Treiber, uhr, zeitlupe } from './external-jobs-fixtures'

const repo = new ExternalJobsRepository()
const ids = (jobs: Array<{ jobId: string }>) => jobs.map((j) => j.jobId)

/** Fuenf Auftraege zu verschiedenen Zeiten, zwei Libraries, zwei Batches, einer in anderem Pool. */
async function bestand(): Promise<void> {
  uhr(1); await repo.create(auftrag('a1', { correlation: { jobId: 'a1', libraryId: 'lib-a', batchId: 'b-1', batchName: 'Herbst', source: { itemId: 'datei-a1', name: 'Protokoll Mai.pdf' } } }))
  uhr(2); await repo.create(auftrag('a2', { status: 'running', correlation: { jobId: 'a2', libraryId: 'lib-a', batchId: 'b-1', batchName: 'Herbst', source: { itemId: 'datei-a2', name: 'Notiz.md' } } }))
  uhr(3); await repo.create(auftrag('b1', { libraryId: 'lib-b', status: 'failed', job_type: 'audio', result: { savedItemId: 'ergebnis-b1' }, correlation: { jobId: 'b1', libraryId: 'lib-b', batchName: 'Alpha', source: { itemId: 'datei-b1', name: 'Rede.mp3' } } }))
  uhr(4); await repo.create(auftrag('a3', { status: 'completed', correlation: { jobId: 'a3', libraryId: 'lib-a', batchName: '', source: { itemId: 'datei-a1', name: 'Protokoll Mai.pdf' } } }))
  vi.stubEnv('JOBS_WORKER_POOL_ID', 'andere-app')
  uhr(5); await repo.create(auftrag('x1'))
  vi.stubEnv('JOBS_WORKER_POOL_ID', 'default')
}

describe.each(p4Treiber())('external_jobs (Lesen): $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(async () => { await treiber.leeren(); zeitlupe(); await bestand() })
  afterEach(() => { vi.useRealTimers() })

  it('listet die Auftraege eines Nutzers im eigenen Pool, neueste zuerst, seitenweise', async () => {
    const alle = await repo.listByUserEmail(NUTZER, {})
    expect(ids(alle.items)).toEqual(['a3', 'b1', 'a2', 'a1'])
    expect(alle).toMatchObject({ total: 4, page: 1, limit: 20 })
    const seite2 = await repo.listByUserEmail(NUTZER, { page: 2, limit: 3 })
    expect(ids(seite2.items)).toEqual(['a1'])
    expect(seite2.total).toBe(4)
    expect((await repo.listByUserEmail('andere@example.org', {})).total).toBe(0)
  })

  it('filtert nach Library, Status, Batch und Teiltext ohne Gross-/Kleinschreibung', async () => {
    const f = (o: Parameters<ExternalJobsRepository['listByUserWithFilters']>[1]) => repo.listByUserWithFilters(NUTZER, o).then((r) => ids(r.items))
    expect(await f({ libraryId: 'lib-a' })).toEqual(['a3', 'a2', 'a1'])
    expect(await f({ status: 'running' })).toEqual(['a2'])
    expect(await f({ status: ['failed', 'completed'] })).toEqual(['a3', 'b1'])
    expect(await f({ status: [] })).toEqual([])
    expect(await f({ batchId: 'b-1' })).toEqual(['a2', 'a1'])
    expect(await f({ batchName: 'Alpha' })).toEqual(['b1'])
    expect(await f({ q: 'protokoll' })).toEqual(['a3', 'a1'])
    expect(await f({ q: 'DATEI-B' })).toEqual(['b1'])
    expect(await f({ q: 'a2' })).toEqual(['a2'])
    expect(await f({ q: 'mai.pdf', libraryId: 'lib-a', status: 'queued' })).toEqual(['a1'])
    expect(await f({ q: '.*' })).toEqual([])
  })

  it('findet den juengsten Auftrag zu Quelle, Quellname, Ergebnis und Datei', async () => {
    expect((await repo.findLatestBySourceItem(NUTZER, 'lib-a', 'datei-a1'))?.jobId).toBe('a3')
    expect((await repo.findLatestBySourceName(NUTZER, 'lib-a', 'Notiz.md'))?.jobId).toBe('a2')
    expect((await repo.findLatestByResultItem(NUTZER, 'ergebnis-b1'))?.jobId).toBe('b1')
    expect((await repo.findLatestByFileIdAuto(NUTZER, 'lib-b', 'ergebnis-b1'))?.jobId).toBe('b1')
    expect((await repo.findLatestByFileIdAuto(NUTZER, 'lib-b', 'datei-b1'))?.jobId).toBe('b1')
    expect(await repo.findLatestBySourceItem(NUTZER, 'lib-b', 'datei-a1')).toBeNull()
    expect(await repo.findLatestBySourceItem(NUTZER, 'lib-a', 'datei-x1')).toBeNull()
  })

  it('zaehlt nach Status, nennt Batch-Namen und den aeltesten wartenden Auftrag', async () => {
    expect(await repo.countByStatus(NUTZER, {})).toEqual({ queued: 1, running: 1, completed: 1, failed: 1, pendingStorage: 0, total: 4 })
    expect(await repo.countByStatus(NUTZER, { libraryId: 'lib-a', batchName: 'Herbst' })).toMatchObject({ queued: 1, running: 1, total: 2 })
    expect(await repo.listDistinctBatchNames(NUTZER)).toEqual(['Alpha', 'Herbst'])
    expect(await repo.listDistinctBatchNames(NUTZER, 'lib-a')).toEqual(['Herbst'])
    expect(await repo.getOldestQueuedUpdatedAt(NUTZER, {})).toEqual(uhr(1))
    expect(await repo.getOldestQueuedUpdatedAt(NUTZER, { libraryId: 'lib-b' })).toBeNull()
  })

  it('findet aktive Auftraege einer Art und die Warteschlange des Pools', async () => {
    expect(ids(await repo.findeAktive('lib-a', 'pdf')).sort()).toEqual(['a1', 'a2'])
    expect(await repo.findeAktive('lib-b', 'audio')).toEqual([])
    expect(ids(await repo.listQueued())).toEqual(['a1'])
    expect(await repo.countRunning()).toBe(1)
    vi.stubEnv('JOBS_WORKER_POOL_ID', 'andere-app')
    expect(ids(await repo.listQueued())).toEqual(['x1'])
    expect(await repo.countRunning()).toBe(0)
    vi.stubEnv('JOBS_WORKER_POOL_ID', 'default')
  })
})
