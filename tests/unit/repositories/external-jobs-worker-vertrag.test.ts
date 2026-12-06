/**
 * Contract-Test `external_jobs` + `worker_heartbeats`, Worker (Welle P4): Holen
 * nach gerechter Platzvergabe, ohne Doppelvergabe bei gleichzeitigem Zugriff,
 * Aufraeumen haengender und verwaister Auftraege ueber den Herzschlag. Gegen
 * MongoDB (Attrappe) und PostgreSQL (PGlite, optional Server).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe-p4')).mongoServiceAttrappeP4())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))

import { raeumeVerwaisteJobs } from '@/lib/external-jobs/verwaiste-jobs'
import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { findeLebendeWorkerIds, upsertHerzschlag } from '@/lib/repositories/worker-herzschlag-repo'
import { auftrag, p4Treiber, traceVon, uhr, zeitlupe } from './external-jobs-fixtures'

const repo = new ExternalJobsRepository()
const PROZESS = { pool: 'default', pid: 1, host: 'rechner' }

async function warte(jobId: string, minute: number, libraryId?: string | null): Promise<void> {
  uhr(minute)
  const job = auftrag(jobId, libraryId === undefined ? {} : { libraryId: libraryId as string })
  if (libraryId === null) delete (job as { libraryId?: string }).libraryId
  await repo.create(job)
}

async function laufend(jobId: string, minute: number, libraryId: string): Promise<void> {
  await warte(jobId, minute, libraryId)
  await repo.setStatus(jobId, 'running')
}

describe.each(p4Treiber())('external_jobs (Worker): $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(async () => { await treiber.leeren(); zeitlupe() })
  afterEach(() => { vi.useRealTimers() })

  it('gibt den Platz der Library mit den wenigsten laufenden Auftraegen, nicht dem aeltesten', async () => {
    await laufend('a-lauf-1', 0, 'lib-a')
    await laufend('a-lauf-2', 0, 'lib-a')
    await warte('a-1', 1, 'lib-a')
    await warte('b-2', 3, 'lib-b')
    await warte('b-1', 2, 'lib-b')
    uhr(10)
    const geholt = await repo.claimNextQueuedJob('w1')
    expect(geholt).toMatchObject({ jobId: 'b-1', status: 'running', workerId: 'w1', claimedAt: uhr(10), updatedAt: uhr(10) })
    expect((await repo.claimNextQueuedJob('w1'))?.jobId).toBe('b-2')
    expect((await repo.claimNextQueuedJob('w1'))?.jobId).toBe('a-1')
    expect(await repo.claimNextQueuedJob('w1')).toBeNull()
  })

  it('bei Gleichstand wartet die aelteste Library vor, ohne Library kommt zuletzt', async () => {
    await warte('ohne', 1, null)
    await warte('c-1', 1, 'lib-c')
    await warte('b-1', 1, 'lib-b')
    await warte('d-1', 0, 'lib-d')
    const reihenfolge: Array<string | undefined> = []
    for (let i = 0; i < 4; i++) reihenfolge.push((await repo.claimNextQueuedJob('w1'))?.jobId)
    expect(reihenfolge).toEqual(['d-1', 'b-1', 'c-1', 'ohne'])
  })

  it('zwei Worker greifen gleichzeitig zu: nur einer bekommt den Auftrag', async () => {
    await warte('j1', 1, 'lib-a')
    const [eins, zwei] = await Promise.all([repo.claimNextQueuedJob('w1'), repo.claimNextQueuedJob('w2')])
    const geholt = [eins, zwei].filter((j) => j !== null)
    expect(geholt).toHaveLength(1)
    expect((await repo.get('j1'))?.workerId).toBe(geholt[0]?.workerId)
  })

  it('viele Worker, mehrere Auftraege: kein Auftrag wird doppelt vergeben', async () => {
    for (let i = 0; i < 4; i++) await warte(`j${i}`, i, i % 2 === 0 ? 'lib-a' : 'lib-b')
    const runde = await Promise.all(Array.from({ length: 6 }, (_, i) => repo.claimNextQueuedJob(`w${i}`)))
    const vergeben = runde.filter((j) => j !== null).map((j) => j!.jobId)
    expect(new Set(vergeben).size).toBe(vergeben.length)
    for (const jobId of vergeben) expect((await repo.get(jobId))?.status).toBe('running')
  })

  it('holt nur aus dem eigenen Pool', async () => {
    vi.stubEnv('JOBS_WORKER_POOL_ID', 'andere-app')
    await warte('fremd', 0, 'lib-a')
    vi.stubEnv('JOBS_WORKER_POOL_ID', 'default')
    expect(await repo.claimNextQueuedJob('w1')).toBeNull()
    expect((await repo.get('fremd'))?.status).toBe('queued')
  })

  it('raeumt haengende Auftraege auf, auf Wunsch nur die eines Nutzers', async () => {
    await laufend('alt', 0, 'lib-a')
    await repo.initializeTrace('alt')
    await laufend('frisch', 50, 'lib-a')
    uhr(60)
    expect(await repo.countStaleRunning(30 * 60_000)).toBe(1)
    expect(await repo.runningLebenszeichen()).toHaveLength(2)
    expect((await repo.reapStaleRunning(30 * 60_000, { filter: { userEmail: 'andere@example.org' } })).reaped).toBe(0)
    const ergebnis = await repo.reapStaleRunning(30 * 60_000, { workerId: 'w-reaper' })
    expect(ergebnis).toEqual({
      reaped: 1, ids: ['alt'],
      details: [{ jobId: 'alt', jobType: 'pdf', fileName: 'Bericht alt.pdf', lastUpdatedAt: uhr(0).toISOString(), stillstandMs: 60 * 60_000 }],
    })
    const alt = await repo.get('alt')
    expect(alt?.error).toMatchObject({ code: 'stale_running_reaped', details: { reaperWorkerId: 'w-reaper', maxAgeMs: 30 * 60_000 } })
    expect(traceVon(alt).events?.map((e) => e.name)).toEqual(['stale_running_reaped'])
    expect((await repo.get('frisch'))?.status).toBe('running')
  })

  it('Herzschlag: Beginn bleibt, letztes Lebenszeichen wandert, Lebende ab Stichtag', async () => {
    await upsertHerzschlag('w1', PROZESS, uhr(0))
    await upsertHerzschlag('w1', { ...PROZESS, pid: 2 }, uhr(5))
    await upsertHerzschlag('w2', PROZESS, uhr(1))
    expect([...await findeLebendeWorkerIds(['w1', 'w2', 'w3'], uhr(3))]).toEqual(['w1'])
    expect([...await findeLebendeWorkerIds(['w1', 'w2'], uhr(0))].sort()).toEqual(['w1', 'w2'])
    expect(await findeLebendeWorkerIds([], uhr(0))).toEqual(new Set())
  })

  it('verwaiste Auftraege ueber den Herzschlag: neu einreihen, beim Grenzwert aufgeben, Lebende bleiben', async () => {
    const wiederholbar = { job_type: 'translation', operation: 'translate' }
    for (const [jobId, workerId] of [['tot-1', 'w-tot'], ['tot-2', 'w-tot'], ['lebt', 'w-lebt'], ['pdf', 'w-tot']]) {
      uhr(0)
      await repo.create(auftrag(jobId, jobId === 'pdf' ? {} : wiederholbar))
      await repo.acquireStartLock(jobId, { startRequestId: null, workerId, pid: 1, at: uhr(0) }, workerId)
      await repo.initializeTrace(jobId)
    }
    await upsertHerzschlag('w-lebt', PROZESS, uhr(9))
    await upsertHerzschlag('w-tot', PROZESS, uhr(0))
    const jetzt = uhr(10)
    const erste = await raeumeVerwaisteJobs({ eigeneWorkerId: 'w-ich', totNachMs: 5 * 60_000, maxNeuEinreihungen: 1, jetzt })
    expect(erste).toEqual({ neuEingereiht: ['tot-1', 'tot-2'], aufgegeben: [], demReaperUeberlassen: ['pdf'] })
    const eingereiht = await repo.get('tot-1')
    expect(eingereiht).toMatchObject({ status: 'queued', restartRequeues: 1 })
    for (const feld of ['workerId', 'claimedAt', 'startLock']) expect(eingereiht).not.toHaveProperty(feld)
    expect((await repo.get('lebt'))?.status).toBe('running')

    await repo.acquireStartLock('tot-1', { startRequestId: null, workerId: 'w-tot', pid: 1, at: uhr(10) }, 'w-tot')
    const zweite = await raeumeVerwaisteJobs({ eigeneWorkerId: 'w-ich', totNachMs: 5 * 60_000, maxNeuEinreihungen: 1, jetzt: uhr(20) })
    expect(zweite.aufgegeben).toEqual(['tot-1'])
    const aufgegeben = await repo.get('tot-1')
    expect(aufgegeben?.error?.code).toBe('worker_restart_giveup')
    expect(traceVon(aufgegeben).events?.map((e) => e.name)).toEqual(['requeued_after_restart', 'worker_restart_giveup'])
  })
})
