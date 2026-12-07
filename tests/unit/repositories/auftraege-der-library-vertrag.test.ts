/**
 * Contract-Test der Naht `auftraegeDerLibrary` (Welle H4) in der eigenen
 * Datenbank, gegen MongoDB (Attrappe) und PostgreSQL (PGlite): nur eigene
 * Auftraege der Library, Abbrechen aus `queued`/`running`, Neu-Einreihen aus
 * `failed`/`completed`; fremde Auftraege sind „nicht gefunden“. Dazu: Die
 * Fassade fragt fuer eine Library ueber die Naht.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe-p4')).mongoServiceAttrappeP4())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))

import { ABBRUCH_VON_HAND_CODE } from '@/lib/external-jobs/job-abbruch-waechter'
import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { auftraegeDerLibrary } from '@/lib/repositories/auftraege-der-library'
import { NUTZER, auftrag, p4Treiber, uhr, zeitlupe } from './external-jobs-fixtures'

const repo = new ExternalJobsRepository()
const ANDERE = 'andere@example.org'

async function bestand(): Promise<void> {
  uhr(1); await repo.create(auftrag('w1'))
  uhr(2); await repo.create(auftrag('l1', { status: 'running' }))
  uhr(3); await repo.create(auftrag('f1', { status: 'failed', error: { code: 'x', message: 'kaputt' } }))
  uhr(4); await repo.create(auftrag('c1', { status: 'completed' }))
  uhr(5); await repo.create(auftrag('fremd', { userEmail: ANDERE }))
  uhr(6); await repo.create(auftrag('b1', { libraryId: 'lib-b', correlation: { jobId: 'b1', libraryId: 'lib-b' } }))
}

describe.each(p4Treiber())('auftraegeDerLibrary (eigene Datenbank): $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(async () => { await treiber.leeren(); zeitlupe(); await bestand() })
  afterEach(() => { vi.useRealTimers() })

  it('liest nur eigene Auftraege dieser Library', async () => {
    const a = await auftraegeDerLibrary('lib-a')
    const { items, total } = await a.liste(NUTZER, {}, { skip: 0, limit: 10 })
    expect(items.map((j) => j.jobId)).toEqual(['c1', 'f1', 'l1', 'w1'])
    expect(total).toBe(4)
    expect((await a.holen(NUTZER, 'w1'))?.jobId).toBe('w1')
    expect(await a.holen(NUTZER, 'fremd')).toBeNull()
    expect(await a.holen(NUTZER, 'b1')).toBeNull()
    expect(await a.zaehleNachStatus(NUTZER, {})).toMatchObject({ queued: 1, running: 1, failed: 1, completed: 1 })
    expect((await a.neuester(NUTZER, { nach: 'quelle-id', itemId: 'datei-c1' }))?.jobId).toBe('c1')
  })

  it('bricht eigene wartende und laufende Auftraege ab, sonst nichts', async () => {
    const a = await auftraegeDerLibrary('lib-a')
    expect(await a.abbrechen(NUTZER, 'w1', 'im Test')).toEqual({ ergebnis: 'erledigt', status: 'failed' })
    expect(await a.abbrechen(NUTZER, 'l1', 'im Test')).toEqual({ ergebnis: 'erledigt', status: 'failed' })
    const w1 = await repo.get('w1')
    expect(w1).toMatchObject({ status: 'failed', error: { code: ABBRUCH_VON_HAND_CODE } })
    expect(w1?.error?.message).toContain('im Test')
    expect(await a.abbrechen(NUTZER, 'c1', 'im Test')).toEqual({ ergebnis: 'unpassender-status', status: 'completed' })
    expect(await a.abbrechen(NUTZER, 'fremd', 'im Test')).toEqual({ ergebnis: 'nicht-gefunden', status: null })
    expect(await a.abbrechen(NUTZER, 'b1', 'im Test')).toEqual({ ergebnis: 'nicht-gefunden', status: null })
    expect((await repo.get('fremd'))?.status).toBe('queued')
  })

  it('reiht eigene beendete Auftraege neu ein, laufende nicht', async () => {
    const a = await auftraegeDerLibrary('lib-a')
    expect(await a.neuEinreihen(NUTZER, 'f1')).toEqual({ ergebnis: 'erledigt', status: 'queued' })
    expect(await repo.get('f1')).toMatchObject({ status: 'queued' })
    expect((await repo.get('f1'))?.error).toBeUndefined()
    expect(await a.neuEinreihen(NUTZER, 'c1')).toEqual({ ergebnis: 'erledigt', status: 'queued' })
    expect(await a.neuEinreihen(NUTZER, 'l1')).toEqual({ ergebnis: 'unpassender-status', status: 'running' })
    expect(await a.neuEinreihen(NUTZER, 'fremd')).toEqual({ ergebnis: 'nicht-gefunden', status: null })
  })

  it('die Fassade fragt fuer eine Library ueber die Naht', async () => {
    const r = await repo.listByUserWithFilters(NUTZER, { libraryId: 'lib-b' })
    expect(r.items.map((j) => j.jobId)).toEqual(['b1'])
    expect((await repo.countByStatus(NUTZER, { libraryId: 'lib-a' })).total).toBe(4)
    expect(await repo.listDistinctBatchNames(NUTZER, 'lib-a')).toEqual([])
  })
})
