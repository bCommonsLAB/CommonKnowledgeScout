/**
 * Auffrischung von Nachbarn und Teppich nach einer Aenderung am Index (Owner 29.11.2026):
 * ein Stapel loest nicht je Dokument einen Lauf aus, und der Teppich kommt nach dem letzten Lauf.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const repo = {
  findeAktive: vi.fn(),
  mergeParameters: vi.fn(),
  get: vi.fn(),
}
const enqueueSimilarity = vi.fn(async (_a: unknown) => ({ jobId: 'neu', jobSecret: 's' }))
const enqueueTeppich = vi.fn(async (_a: unknown) => ({ jobId: 'teppich' }))
const tickNow = vi.fn(async () => undefined)

vi.mock('@/lib/external-jobs-repository', () => ({ ExternalJobsRepository: vi.fn(() => repo) }))
vi.mock('@/lib/external-jobs/enqueue-doc-similarity', () => ({ enqueueDocSimilarityJob: (a: unknown) => enqueueSimilarity(a) }))
vi.mock('@/lib/external-jobs/enqueue-doc-teppich', () => ({ enqueueDocTeppichJob: (a: unknown) => enqueueTeppich(a) }))
vi.mock('@/lib/external-jobs-worker', () => ({ ExternalJobsWorker: { tickNow: () => tickNow() } }))
vi.mock('@/lib/debug/logger', () => ({ FileLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import {
  entscheideAuffrischung, entscheideFolge, fordereTeppichAuffrischung, fordereTeppichAuffrischungNachArbeit, setzeAuffrischungFort,
} from '@/lib/external-jobs/teppich-auffrischung'
import type { Library } from '@/types/library'

const mitTeppich = { config: { publicPublishing: { carpetEnabled: true } } } as unknown as Library
const ohneTeppich = { config: { publicPublishing: {} } } as unknown as Library
const anforderung = { library: mitTeppich, libraryId: 'lib', userEmail: 'person@example.org', anlass: 'test' }

beforeEach(() => {
  vi.clearAllMocks()
  repo.findeAktive.mockResolvedValue([])
})

describe('entscheideAuffrischung', () => {
  it('reiht ein, wenn nichts wartet oder laeuft', () => {
    expect(entscheideAuffrischung([])).toEqual({ art: 'einreihen' })
  })
  it('ein wartender Lauf nimmt alles mit — auch wenn daneben einer laeuft', () => {
    expect(entscheideAuffrischung([{ jobId: 'a', status: 'running' }, { jobId: 'b', status: 'queued' }])).toEqual({ art: 'warten', jobId: 'b' })
  })
  it('an einem laufenden Lauf wird der Nachlauf vorgemerkt', () => {
    expect(entscheideAuffrischung([{ jobId: 'a', status: 'running' }])).toEqual({ art: 'vormerken', jobId: 'a' })
  })
})

describe('entscheideFolge', () => {
  it('der Nachlauf geht vor, der Teppich kommt nach dem letzten Lauf', () => {
    expect(entscheideFolge({ erneut: true, danachTeppich: true })).toBe('nachlauf')
    expect(entscheideFolge({ danachTeppich: true })).toBe('teppich')
    expect(entscheideFolge({})).toBe('nichts')
    expect(entscheideFolge(undefined)).toBe('nichts')
  })
})

describe('fordereTeppichAuffrischung', () => {
  it('ohne Teppich an der Library: nichts, auch keine Abfrage', async () => {
    expect(await fordereTeppichAuffrischung({ ...anforderung, library: ohneTeppich })).toBe('aus')
    expect(repo.findeAktive).not.toHaveBeenCalled()
    expect(enqueueSimilarity).not.toHaveBeenCalled()
  })
  it('reiht einen Nachbar-Lauf ein, der den Teppich anhaengt, und stoesst den Worker an', async () => {
    expect(await fordereTeppichAuffrischung(anforderung)).toBe('eingereiht')
    expect(enqueueSimilarity).toHaveBeenCalledWith({ libraryId: 'lib', userEmail: 'person@example.org', danachTeppich: true })
    expect(tickNow).toHaveBeenCalledTimes(1)
  })
  it('hundert Dokumente im Stapel: ein Lauf, danach nur Vormerkungen', async () => {
    expect(await fordereTeppichAuffrischung(anforderung)).toBe('eingereiht')
    repo.findeAktive.mockResolvedValue([{ jobId: 'neu', status: 'running' }])
    for (let i = 0; i < 99; i++) expect(await fordereTeppichAuffrischung(anforderung)).toBe('nachlauf_vorgemerkt')
    expect(enqueueSimilarity).toHaveBeenCalledTimes(1)
    expect(repo.mergeParameters).toHaveBeenLastCalledWith('neu', { erneut: true })
  })
  it('ein von Hand eingereihter, wartender Lauf zieht den Teppich jetzt nach', async () => {
    repo.findeAktive.mockResolvedValue([{ jobId: 'hand', status: 'queued' }])
    expect(await fordereTeppichAuffrischung(anforderung)).toBe('wartet_schon')
    expect(repo.mergeParameters).toHaveBeenCalledWith('hand', { danachTeppich: true })
    expect(enqueueSimilarity).not.toHaveBeenCalled()
  })
  it('nach getaner Arbeit: ein Fehler wird gemeldet, nicht geworfen', async () => {
    repo.findeAktive.mockRejectedValue(new Error('Mongo weg'))
    await expect(fordereTeppichAuffrischung(anforderung)).rejects.toThrow('Mongo weg')
    expect(await fordereTeppichAuffrischungNachArbeit(anforderung)).toBe('fehler')
  })
})

describe('setzeAuffrischungFort', () => {
  const job = { jobId: 'a', libraryId: 'lib', userEmail: 'person@example.org' }
  it('vorgemerkter Nachlauf: neuer Nachbar-Lauf mit Teppich, noch kein Teppich', async () => {
    repo.get.mockResolvedValue({ parameters: { erneut: true, danachTeppich: true } })
    expect(await setzeAuffrischungFort(job)).toBe('nachlauf')
    expect(enqueueSimilarity).toHaveBeenCalledWith({ libraryId: 'lib', userEmail: 'person@example.org', danachTeppich: true })
    expect(enqueueTeppich).not.toHaveBeenCalled()
  })
  it('sonst der Teppich', async () => {
    repo.get.mockResolvedValue({ parameters: { danachTeppich: true } })
    expect(await setzeAuffrischungFort(job)).toBe('teppich')
    expect(enqueueTeppich).toHaveBeenCalledWith({ libraryId: 'lib', userEmail: 'person@example.org' })
  })
  it('ein Lauf von Hand ohne Auftrag: nichts', async () => {
    repo.get.mockResolvedValue({ parameters: {} })
    expect(await setzeAuffrischungFort(job)).toBe('nichts')
    expect(enqueueTeppich).not.toHaveBeenCalled()
    expect(tickNow).not.toHaveBeenCalled()
  })
})
