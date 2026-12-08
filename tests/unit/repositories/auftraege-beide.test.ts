/**
 * Welle H4b: Sicht auf die Auftraege einer verbundenen Library an zwei Orten
 * (dieses Geraet und die Web-Instanz). Mischen nach `updatedAt`, Seiten ueber
 * beide Orte, Summen, Steuern dort, wo der Auftrag liegt; ein Fehler an einem
 * Ort ist ein Fehler, kein halbes Ergebnis.
 */
import { describe, expect, it, vi } from 'vitest'
import { beideAuftraege } from '@/lib/repositories/auftraege-der-library-beide'
import type { AuftraegeDerLibrary } from '@/lib/repositories/auftraege-der-library-typen'
import type { ExternalJob } from '@/types/external-job'

function j(jobId: string, minute: number): ExternalJob {
  const t = new Date(Date.UTC(2026, 11, 8, 10, minute))
  return { jobId, status: 'queued', updatedAt: t, createdAt: t } as ExternalJob
}

function ort(jobs: ExternalJob[], mehr: Partial<AuftraegeDerLibrary> = {}): AuftraegeDerLibrary {
  return {
    liste: vi.fn(async (_u, _f, s) => ({ items: jobs.slice(s.skip, s.skip + s.limit), total: jobs.length })),
    holen: vi.fn(async (_u, id) => jobs.find((x) => x.jobId === id) ?? null),
    zaehleNachStatus: vi.fn(async () => ({ queued: jobs.length })),
    batchNamen: vi.fn(async () => jobs.map((x) => `b-${x.jobId}`)),
    aeltesteWartende: vi.fn(async () => (jobs.length ? jobs[jobs.length - 1].updatedAt as Date : null)),
    neuester: vi.fn(async () => jobs[0] ?? null),
    abbrechen: vi.fn(async (_u, id) => (jobs.some((x) => x.jobId === id) ? { ergebnis: 'erledigt' as const, status: 'failed' as const } : { ergebnis: 'nicht-gefunden' as const, status: null })),
    neuEinreihen: vi.fn(async () => ({ ergebnis: 'nicht-gefunden' as const, status: null })),
    ...mehr,
  }
}

const U = 'lokal@geraet'

describe('beideAuftraege', () => {
  const lokal = ort([j('l2', 30), j('l1', 10)])
  const web = ort([j('w2', 40), j('w1', 20)])
  const a = beideAuftraege(async () => lokal, web)

  it('mischt nach updatedAt und schneidet die Seite ueber beide Orte', async () => {
    expect((await a.liste(U, {}, { skip: 0, limit: 3 })).items.map((x) => x.jobId)).toEqual(['w2', 'l2', 'w1'])
    const s2 = await a.liste(U, {}, { skip: 2, limit: 2 })
    expect(s2.items.map((x) => x.jobId)).toEqual(['w1', 'l1'])
    expect(s2.total).toBe(4)
    expect(web.liste).toHaveBeenLastCalledWith(U, {}, { skip: 0, limit: 4 })
  })

  it('Summen, Namen, aeltester wartender, juengster', async () => {
    expect(await a.zaehleNachStatus(U, {})).toEqual({ queued: 4 })
    expect(await a.batchNamen(U)).toEqual(['b-l1', 'b-l2', 'b-w1', 'b-w2'])
    expect(await a.aeltesteWartende(U, {})).toEqual(new Date(Date.UTC(2026, 11, 8, 10, 10)))
    expect((await a.neuester(U, { nach: 'quelle-id', itemId: 'x' }))?.jobId).toBe('w2')
  })

  it('lesen und steuern dort, wo der Auftrag liegt', async () => {
    expect((await a.holen(U, 'l1'))?.jobId).toBe('l1')
    expect((await a.holen(U, 'w1'))?.jobId).toBe('w1')
    expect(await a.abbrechen(U, 'l2', 'Panel')).toEqual({ ergebnis: 'erledigt', status: 'failed' })
    expect(web.abbrechen).not.toHaveBeenCalled()
    expect(await a.abbrechen(U, 'w2', 'Panel')).toEqual({ ergebnis: 'erledigt', status: 'failed' })
    expect(web.abbrechen).toHaveBeenCalledWith(U, 'w2', 'Panel')
  })

  it('ein Fehler an einem Ort ist ein Fehler der ganzen Antwort', async () => {
    const kaputt = ort([], { liste: vi.fn(async () => { throw new Error('Web-Instanz nicht erreichbar') }) })
    await expect(beideAuftraege(async () => lokal, kaputt).liste(U, {}, { skip: 0, limit: 5 })).rejects.toThrow(/nicht erreichbar/)
  })
})
