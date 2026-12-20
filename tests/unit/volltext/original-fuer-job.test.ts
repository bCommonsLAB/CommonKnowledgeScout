/**
 * Start-Route, Volltext-Zweig: Original ueber die Adresse laden (ohne Netz, Abruf
 * ersetzt). Erfolg ist im Trace benannt; ein Fehlschlag steht am Job UND an der Datei.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/debug/logger', () => ({ FileLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/external-jobs-watchdog', () => ({ clearWatchdog: vi.fn() }))
const vermerkt: string[] = []
vi.mock('@/lib/volltext/volltext-abschluss', () => ({
  vermerkeVolltextFehlschlag: vi.fn(async (a: { grund: string }) => { vermerkt.push(a.grund); return true }),
}))

import { ladeOriginalFuerJob } from '@/lib/volltext/original-fuer-job'
import type { OriginalAbruf } from '@/lib/volltext/original-abruf'
import type { ExternalJob } from '@/types/external-job'
import type { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import type { StorageProvider } from '@/lib/storage/types'

const URL_PDF = 'https://example.org/a.pdf'
const jetzt = '2026-12-20T10:00:00.000Z'
const geladen = (mimeType: string): OriginalAbruf => ({
  ok: true, url: URL_PDF, buffer: Buffer.from('%PDF-1.7'), mimeType, dateiname: 'a.pdf',
  bytes: 8, sha256: 'abc', endAdresse: URL_PDF, abgerufenAm: jetzt,
})

function repo() {
  const ereignisse: Array<{ name: string; attributes?: Record<string, unknown> }> = []
  const status: Array<{ status: string; code?: string }> = []
  const r = {
    updateStep: vi.fn(async () => undefined),
    traceAddEvent: vi.fn(async (_id: string, e: { name: string; attributes?: Record<string, unknown> }) => { ereignisse.push(e) }),
    setStatus: vi.fn(async (_id: string, s: string, extra?: { error?: { code?: string } }) => { status.push({ status: s, code: extra?.error?.code }) }),
  } as unknown as ExternalJobsRepository
  return { r, ereignisse, status }
}

const job = { jobId: 'j1', correlation: { source: { itemId: 'd1', originalUrl: URL_PDF } } } as unknown as ExternalJob
const provider = {} as StorageProvider

beforeEach(() => { vermerkt.length = 0 })

describe('ladeOriginalFuerJob', () => {
  it('liefert das PDF und das Ereignis fuer den Trace, schreibt es aber nicht selbst', async () => {
    // Die Start-Route schreibt es nach initializeTrace — vorher geschrieben, waere es geloescht.
    const { r, ereignisse, status } = repo()
    const erg = await ladeOriginalFuerJob({ jobId: 'j1', job, url: URL_PDF, repo: r, provider, abruf: async () => geladen('application/pdf') })
    expect(erg.ok).toBe(true)
    if (!erg.ok) return
    expect(await erg.blob.text()).toBe('%PDF-1.7')
    expect(erg.ereignis).toMatchObject({ name: 'original_ueber_adresse', attributes: { host: 'example.org', bytes: 8, sha256: 'abc' } })
    expect(ereignisse).toEqual([])
    expect(status).toEqual([])
    expect(vermerkt).toEqual([])
  })

  it('nimmt in Q1 nur PDF: anderer Typ ist typ_unpassend, am Job und an der Datei', async () => {
    const { r, ereignisse, status } = repo()
    const erg = await ladeOriginalFuerJob({ jobId: 'j1', job, url: URL_PDF, repo: r, provider, abruf: async () => geladen('application/msword') })
    expect(erg).toMatchObject({ ok: false, code: 'original_typ_unpassend' })
    expect(ereignisse[0].name).toBe('original_ueber_adresse_gescheitert')
    expect(status).toEqual([{ status: 'failed', code: 'original_typ_unpassend' }])
    expect(vermerkt[0]).toMatch(/^typ_unpassend: /)
  })

  it('vermerkt einen endgueltigen Abruf-Fehler ohne Wiederholung', async () => {
    const { r, status } = repo()
    const abruf = vi.fn(async (): Promise<OriginalAbruf> => ({
      ok: false, url: URL_PDF, grund: 'http_status', status: 404, meldung: 'HTTP 404', wiederholbar: false, abgerufenAm: jetzt,
    }))
    const erg = await ladeOriginalFuerJob({ jobId: 'j1', job, url: URL_PDF, repo: r, provider, abruf })
    expect(erg).toEqual({ ok: false, code: 'original_http_status', meldung: 'HTTP 404' })
    expect(abruf).toHaveBeenCalledTimes(1)
    expect(status).toEqual([{ status: 'failed', code: 'original_http_status' }])
    expect(vermerkt).toEqual(['http_status: HTTP 404'])
  })
})
