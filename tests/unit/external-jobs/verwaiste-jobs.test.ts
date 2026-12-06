/**
 * Unit-Tests fuer die Neustart-Erkennung (Befund 04.12.2026): Herzschlag der Prozesse
 * (`worker-herzschlag.ts`) und das Neu-Einreihen verwaister Jobs (`verwaiste-jobs.ts`).
 *
 * Mongo ist gemockt (Muster wie `reaper.test.ts`): `getCollection` liefert je nach Name
 * die Job- oder die Herzschlag-Collection.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

type AnyFn = ReturnType<typeof vi.fn>

interface MockCollection {
  createIndex: AnyFn
  find: AnyFn
  updateOne: AnyFn
}

function buildCol(rows: unknown[]): MockCollection {
  const toArray = vi.fn().mockResolvedValue(rows)
  return {
    createIndex: vi.fn().mockResolvedValue(undefined),
    find: vi.fn().mockReturnValue({ limit: vi.fn().mockReturnValue({ toArray }), toArray }),
    updateOne: vi.fn().mockResolvedValue({ acknowledged: true, modifiedCount: 1 }),
  }
}

const traceAddEvent = vi.fn().mockResolvedValue(undefined)
const JETZT = new Date('2026-12-04T10:00:00Z')
const TOT_NACH_MS = 60_000

async function lade(jobs: MockCollection, herzschlaege: MockCollection) {
  vi.doMock('@/lib/mongodb-service', () => ({
    getCollection: vi.fn(async (name: string) => (name === 'worker_heartbeats' ? herzschlaege : jobs)),
  }))
  vi.doMock('@/lib/external-jobs-repository', () => ({
    ExternalJobsRepository: class { traceAddEvent = traceAddEvent },
  }))
  return import('@/lib/external-jobs/verwaiste-jobs')
}

function job(jobId: string, workerId: string, extra: Record<string, unknown> = {}) {
  return { jobId, workerId, job_type: 'translation', operation: 'translate', ...extra }
}

async function lauf(jobs: MockCollection, herzschlaege: MockCollection, max = 2) {
  const { raeumeVerwaisteJobs } = await lade(jobs, herzschlaege)
  return raeumeVerwaisteJobs({ eigeneWorkerId: 'w-ich', totNachMs: TOT_NACH_MS, maxNeuEinreihungen: max, jetzt: JETZT })
}

describe('verwaiste Jobs nach Neustart', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
  })

  it('sucht nur laufende Jobs MIT fremder workerId, alt genug geclaimt — Altbestand bleibt beim Reaper', async () => {
    const jobs = buildCol([])
    await lauf(jobs, buildCol([]))
    const [filter] = jobs.find.mock.calls[0] as [Record<string, unknown>]
    expect(filter.status).toBe('running')
    expect(filter.workerId).toEqual({ $exists: true, $ne: 'w-ich' })
    expect(filter.claimedAt).toEqual({ $lt: new Date(JETZT.getTime() - TOT_NACH_MS) })
    expect(filter).toHaveProperty('$or') // Pool-Filter
    expect(jobs.updateOne).not.toHaveBeenCalled()
  })

  it('reiht einen Job mit toter workerId neu ein: Zaehler, Start-Sperre weg, Trace', async () => {
    const jobs = buildCol([job('j-1', 'w-tot', { restartRequeues: 1 })])
    const ergebnis = await lauf(jobs, buildCol([]))

    expect(ergebnis.neuEingereiht).toEqual(['j-1'])
    const [filter, update] = jobs.updateOne.mock.calls[0] as [Record<string, unknown>, Record<string, Record<string, unknown>>]
    expect(filter).toEqual({ jobId: 'j-1', status: 'running', workerId: 'w-tot' })
    expect(update.$set.status).toBe('queued')
    expect(update.$inc).toEqual({ restartRequeues: 1 })
    expect(update.$unset).toHaveProperty('startLock')
    expect(update.$unset).toHaveProperty('workerId')
    const [jobId, evt] = traceAddEvent.mock.calls[0] as [string, { name: string; attributes: Record<string, unknown> }]
    expect(jobId).toBe('j-1')
    expect(evt.name).toBe('requeued_after_restart')
    expect(evt.attributes).toMatchObject({ alteWorkerId: 'w-tot', versuch: 2, max: 2 })
  })

  it('laesst Jobs eines lebenden Prozesses einer anderen Instanz unberuehrt', async () => {
    const jobs = buildCol([job('j-1', 'w-andere-instanz')])
    const herzschlaege = buildCol([{ workerId: 'w-andere-instanz' }])
    const ergebnis = await lauf(jobs, herzschlaege)

    expect(ergebnis).toEqual({ neuEingereiht: [], aufgegeben: [], demReaperUeberlassen: [] })
    expect(jobs.updateOne).not.toHaveBeenCalled()
    const [hbFilter] = herzschlaege.find.mock.calls[0] as [Record<string, unknown>]
    expect(hbFilter.lastSeen).toEqual({ $gte: new Date(JETZT.getTime() - TOT_NACH_MS) })
  })

  it('setzt den Job auf failed, wenn die Zaehlergrenze erreicht ist', async () => {
    const jobs = buildCol([job('j-1', 'w-tot', { restartRequeues: 2 })])
    const ergebnis = await lauf(jobs, buildCol([]))

    expect(ergebnis.aufgegeben).toEqual(['j-1'])
    const [, update] = jobs.updateOne.mock.calls[0] as [unknown, { $set: { status: string; error: { code: string } } }]
    expect(update.$set.status).toBe('failed')
    expect(update.$set.error.code).toBe('worker_restart_giveup')
    expect((traceAddEvent.mock.calls[0] as [string, { name: string }])[1].name).toBe('worker_restart_giveup')
  })

  it('reiht nicht sicher wiederholbare Jobtypen nicht neu ein (Secretary-Datei-Job)', async () => {
    const jobs = buildCol([job('j-pdf', 'w-tot', { job_type: 'pdf', operation: 'extract' })])
    const ergebnis = await lauf(jobs, buildCol([]))

    expect(ergebnis.demReaperUeberlassen).toEqual(['j-pdf'])
    expect(jobs.updateOne).not.toHaveBeenCalled()
  })

  it('zaehlt nichts, wenn ein paralleler Lauf den Job schon umgestellt hat', async () => {
    const jobs = buildCol([job('j-1', 'w-tot')])
    jobs.updateOne.mockResolvedValue({ acknowledged: true, modifiedCount: 0 })
    const ergebnis = await lauf(jobs, buildCol([]))

    expect(ergebnis.neuEingereiht).toEqual([])
    expect(traceAddEvent).not.toHaveBeenCalled()
  })
})

describe('Herzschlag', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    vi.unstubAllEnvs()
  })

  it('schreibt den Herzschlag per Upsert unter der Prozess-Kennung', async () => {
    const herzschlaege = buildCol([])
    await lade(buildCol([]), herzschlaege)
    const { schreibeHerzschlag, prozessKennung } = await import('@/lib/external-jobs/worker-herzschlag')

    await schreibeHerzschlag(JETZT)

    const [filter, update, optionen] = herzschlaege.updateOne.mock.calls[0] as [
      { workerId: string }, { $set: { lastSeen: Date; pool: string } }, { upsert: boolean },
    ]
    expect(filter.workerId).toBe(prozessKennung())
    expect(update.$set.lastSeen).toBe(JETZT)
    expect(update.$set.pool).toBe('default')
    expect(optionen.upsert).toBe(true)
  })

  it('lehnt eine Tot-Schwelle unter zwei Intervallen und ungueltige Werte laut ab', async () => {
    const { herzschlagSchwellen } = await import('@/lib/external-jobs/worker-herzschlag')
    expect(herzschlagSchwellen()).toEqual({ intervallMs: 10_000, totNachMs: 60_000 })
    vi.stubEnv('JOBS_WORKER_HEARTBEAT_DEAD_AFTER_MS', '15000')
    expect(() => herzschlagSchwellen()).toThrow(/mindestens doppelt/)
    vi.stubEnv('JOBS_WORKER_HEARTBEAT_DEAD_AFTER_MS', 'abc')
    expect(() => herzschlagSchwellen()).toThrow(/ungueltiger Wert/)
  })

  it('liest die Obergrenze der Neu-Einreihungen aus der Umgebung', async () => {
    const { maxNeuEinreihungen } = await import('@/lib/external-jobs/verwaiste-jobs')
    expect(maxNeuEinreihungen()).toBe(2)
    vi.stubEnv('JOBS_WORKER_RESTART_MAX_REQUEUES', '0')
    expect(maxNeuEinreihungen()).toBe(0)
    vi.stubEnv('JOBS_WORKER_RESTART_MAX_REQUEUES', '-1')
    expect(() => maxNeuEinreihungen()).toThrow(/ganze Zahl/)
  })
})
