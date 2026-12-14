/**
 * Wirksame Secretary-Verbindung einer Library (Befund Desktop-Funktionstest
 * 14.12.2026, F1): Einbettung und Chat nutzen dieselbe Verbindung wie Auftraege.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { secretaryVerbindungDerLibrary } from '@/lib/secretary/verbindung-der-library'
import { embedTextRag } from '@/lib/secretary/client'
import type { LibraryLikeForSecretaryConfig } from '@/lib/external-jobs/secretary-url'

const eigene = (apiUrl: string, apiKey = '', useCustomConfig = true) =>
  ({ config: { secretaryService: { useCustomConfig, apiUrl, apiKey } } }) as unknown as LibraryLikeForSecretaryConfig

const umgebung = { url: process.env.SECRETARY_SERVICE_URL, key: process.env.SECRETARY_SERVICE_API_KEY }

beforeEach(() => {
  delete process.env.SECRETARY_SERVICE_URL
  delete process.env.SECRETARY_SERVICE_API_KEY
})

afterEach(() => {
  if (umgebung.url === undefined) delete process.env.SECRETARY_SERVICE_URL
  else process.env.SECRETARY_SERVICE_URL = umgebung.url
  if (umgebung.key === undefined) delete process.env.SECRETARY_SERVICE_API_KEY
  else process.env.SECRETARY_SERVICE_API_KEY = umgebung.key
  vi.unstubAllGlobals()
})

describe('secretaryVerbindungDerLibrary', () => {
  it('nimmt die eigene Verbindung der Library, ohne Umgebung (Desktop-App)', () => {
    const v = secretaryVerbindungDerLibrary(eigene('https://secretary.example/api/', 'k1'))
    expect(v).toEqual({ baseUrl: 'https://secretary.example/api', apiKey: 'k1', quelle: 'library-custom' })
  })

  it('eigene Adresse ohne Schluessel: Schluessel der Umgebung (wie die Start-Route)', () => {
    process.env.SECRETARY_SERVICE_API_KEY = 'env-key'
    expect(secretaryVerbindungDerLibrary(eigene('https://s.example/api')).apiKey).toBe('env-key')
  })

  it('ausgeschaltete eigene Verbindung: Umgebung', () => {
    process.env.SECRETARY_SERVICE_URL = 'https://env.example/api'
    const v = secretaryVerbindungDerLibrary(eigene('https://s.example/api', 'k1', false))
    expect(v.quelle).toBe('env')
    expect(v.baseUrl).toBe('https://env.example/api')
  })

  it('weder Library noch Umgebung: leere Adresse, die Aufrufer werfen laut', async () => {
    const v = secretaryVerbindungDerLibrary({ config: {} } as LibraryLikeForSecretaryConfig)
    expect(v.baseUrl).toBe('')
    await expect(embedTextRag({ markdown: 'x', verbindung: v })).rejects.toThrow('SECRETARY_SERVICE_URL nicht konfiguriert')
  })
})

describe('embedTextRag mit Verbindung der Library', () => {
  it('ruft die Adresse der Library mit deren Schluessel', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ status: 'success', data: { chunks: [] } }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await embedTextRag({ markdown: 'x', verbindung: secretaryVerbindungDerLibrary(eigene('https://s.example/api', 'k1')) })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://s.example/api/rag/embed-text')
    expect((init.headers as Record<string, string>)['X-Secretary-Api-Key']).toBe('k1')
  })
})
