/**
 * Welle K1: Library, Job und Quelldatei gehen an allen Aufrufen der
 * Erschliessung als Kennung an den Secretary.
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExternalJob } from '@/types/external-job'
import { korrelationsHeader } from '@/lib/secretary/korrelation'
import { jobKorrelation, jobKorrelationsHeader } from '@/lib/external-jobs/job-korrelation'
import { callPdfProcess, callTemplateExtractFromUrl, callTextTranslate } from '@/lib/secretary/adapter'

const { fetchWithTimeout } = vi.hoisted(() => ({ fetchWithTimeout: vi.fn() }))
vi.mock('@/lib/utils/fetch-with-timeout', async (original) => ({
  ...(await original<typeof import('@/lib/utils/fetch-with-timeout')>()),
  fetchWithTimeout,
}))

function job(teil: Partial<ExternalJob> = {}): ExternalJob {
  return {
    jobId: 'job-1',
    libraryId: 'lib-1',
    correlation: { jobId: 'job-1', libraryId: 'lib-1', source: { itemId: 'item-9' } },
    ...teil,
  } as ExternalJob
}

function gesendeteHeader(): Record<string, string> {
  return (fetchWithTimeout.mock.calls[0][1] as { headers: Record<string, string> }).headers
}

afterEach(() => fetchWithTimeout.mockReset())

describe('korrelationsHeader (erweitert)', () => {
  it('kennt Job, Quelldatei und Worker-Kennungen', () => {
    expect(korrelationsHeader({
      libraryId: 'lib-1', jobId: 'job-1', sourceItemId: 'item-9',
      workerId: 'w-1', startRequestId: 'req-1', workerPoolId: 'default',
    })).toEqual({
      'X-Library-Id': 'lib-1', 'X-Job-Id': 'job-1', 'X-Source-Item-Id': 'item-9',
      'X-Worker-Id': 'w-1', 'X-Start-Request-Id': 'req-1', 'X-Worker-Pool-Id': 'default',
    })
  })
})

describe('jobKorrelation', () => {
  it('nimmt Library, Job und Quelldatei vom Job', () => {
    expect(jobKorrelationsHeader(job())).toEqual({
      'X-Library-Id': 'lib-1', 'X-Job-Id': 'job-1', 'X-Source-Item-Id': 'item-9',
    })
  })

  it('ohne Quelldatei am Job bleibt deren Header weg — kein Platzhalter', () => {
    const ohne = job({ correlation: { jobId: 'job-1', libraryId: 'lib-1' } })
    expect(jobKorrelationsHeader(ohne)).toEqual({ 'X-Library-Id': 'lib-1', 'X-Job-Id': 'job-1' })
  })

  it('reicht die Worker-Kennungen der Start-Anfrage durch und nimmt eine abweichende Quelldatei', () => {
    const kopf = new Headers({ 'x-worker-id': 'w-1', 'x-start-request-id': 'req-1' })
    expect(jobKorrelation(job(), { startKopfzeilen: kopf, sourceItemId: 'doc-2', workerPoolId: 'pool-a' })).toEqual({
      libraryId: 'lib-1', jobId: 'job-1', sourceItemId: 'doc-2',
      workerId: 'w-1', startRequestId: 'req-1', workerPoolId: 'pool-a',
    })
  })
})

describe('Adapter senden die Kennungen, Auth bleibt unantastbar', () => {
  const kennungen = { 'X-Library-Id': 'lib-1', 'X-Job-Id': 'job-1', Authorization: 'Bearer fremd' }
  const ok = () => new Response('{}', { status: 200 })

  it('callPdfProcess', async () => {
    fetchWithTimeout.mockResolvedValue(ok())
    await callPdfProcess({ url: 'https://s.example/api/pdf/process', formData: new FormData(), apiKey: 'key', correlationHeaders: kennungen })
    expect(gesendeteHeader()).toMatchObject({ 'X-Library-Id': 'lib-1', 'X-Job-Id': 'job-1', Authorization: 'Bearer key' })
  })

  it('callTextTranslate', async () => {
    fetchWithTimeout.mockResolvedValue(ok())
    await callTextTranslate({ url: 'https://s.example/api/transformer/text', text: 't', targetLanguage: 'de', apiKey: 'key', correlationHeaders: kennungen })
    expect(gesendeteHeader()).toMatchObject({ 'X-Library-Id': 'lib-1', Authorization: 'Bearer key', 'Content-Type': 'application/json' })
  })

  it('callTemplateExtractFromUrl', async () => {
    fetchWithTimeout.mockResolvedValue(ok())
    await callTemplateExtractFromUrl({ url: 'https://example.org/a', templateUrl: 'https://s.example/api/transformer/template', apiKey: 'key', correlationHeaders: kennungen })
    expect(gesendeteHeader()).toMatchObject({ 'X-Library-Id': 'lib-1', Authorization: 'Bearer key' })
  })

  it('ohne Kennungen aendert sich nichts', async () => {
    fetchWithTimeout.mockResolvedValue(ok())
    await callPdfProcess({ url: 'https://s.example/api/pdf/process', formData: new FormData(), apiKey: 'key' })
    expect(Object.keys(gesendeteHeader()).sort()).toEqual(['Accept', 'Authorization', 'X-Secretary-Api-Key'])
  })
})
