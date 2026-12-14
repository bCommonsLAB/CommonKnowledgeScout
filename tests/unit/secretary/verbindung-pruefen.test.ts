/**
 * Verbindung zum Secretary prüfen (Befund D3b, Funktionstest Desktop):
 * geprüft wird die gespeicherte Konfiguration, wie ein Auftrag sie nutzt.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { pruefeSecretaryVerbindung } from '@/lib/secretary/verbindung-pruefen'
import type { LibraryLikeForSecretaryConfig } from '@/lib/external-jobs/secretary-url'

type Antworten = Record<string, { status: number; body?: unknown } | Error>

function attrappe(antworten: Antworten) {
  const aufrufe: Array<{ url: string; headers: Record<string, string> }> = []
  const fetchImpl = async (url: string, init: { method: string; headers: Record<string, string> }) => {
    aufrufe.push({ url, headers: init.headers })
    const pfad = Object.keys(antworten).find((p) => url.endsWith(p))
    if (!pfad) throw new Error(`unerwartete Adresse ${url}`)
    const a = antworten[pfad]
    if (a instanceof Error) throw a
    return new Response(JSON.stringify(a.body ?? {}), { status: a.status })
  }
  return { fetchImpl, aufrufe }
}

const eigene = (secretaryService: Record<string, unknown>) =>
  ({ config: { secretaryService } }) as unknown as LibraryLikeForSecretaryConfig

describe('pruefeSecretaryVerbindung', () => {
  const vorher = { url: process.env.SECRETARY_SERVICE_URL, key: process.env.SECRETARY_SERVICE_API_KEY }
  beforeEach(() => { delete process.env.SECRETARY_SERVICE_URL; delete process.env.SECRETARY_SERVICE_API_KEY })
  afterEach(() => {
    if (vorher.url === undefined) delete process.env.SECRETARY_SERVICE_URL; else process.env.SECRETARY_SERVICE_URL = vorher.url
    if (vorher.key === undefined) delete process.env.SECRETARY_SERVICE_API_KEY; else process.env.SECRETARY_SERVICE_API_KEY = vorher.key
  })

  it('eigene Verbindung ein, aber keine Adresse gespeichert: laut, ohne Netzaufruf', async () => {
    const { fetchImpl, aufrufe } = attrappe({})
    const b = await pruefeSecretaryVerbindung(eigene({ useCustomConfig: true, apiKey: 'k' }), fetchImpl)
    expect(b.ok).toBe(false)
    expect(b.adresse).toBeNull()
    expect(b.meldungen.join(' ')).toContain('keine API-URL gespeichert')
    expect(aufrufe).toHaveLength(0)
  })

  it('alles in Ordnung: erreichbar, Schlüssel gültig, Dienste healthy', async () => {
    const { fetchImpl, aufrufe } = attrappe({
      '/api/health/live': { status: 200 },
      '/api/metrics?limit=1': { status: 200 },
      '/api/health/': { status: 200, body: { status: 'healthy' } },
    })
    const b = await pruefeSecretaryVerbindung(eigene({ useCustomConfig: true, apiUrl: 'https://s.example.org/api', apiKey: 'geheim' }), fetchImpl)
    expect(b).toMatchObject({ ok: true, quelle: 'library-custom', erreichbar: true, schluessel: 'gueltig', dienste: 'healthy' })
    expect(aufrufe[1].headers['X-Secretary-Api-Key']).toBe('geheim')
    expect(aufrufe[0].headers['X-Secretary-Api-Key']).toBeUndefined()
    expect(JSON.stringify(b)).not.toContain('geheim')
  })

  it('abgelehnter Schlüssel', async () => {
    const { fetchImpl } = attrappe({
      '/api/health/live': { status: 200 },
      '/api/metrics?limit=1': { status: 401 },
      '/api/health/': { status: 200, body: { status: 'healthy' } },
    })
    const b = await pruefeSecretaryVerbindung(eigene({ useCustomConfig: true, apiUrl: 'https://s.example.org/api', apiKey: 'falsch' }), fetchImpl)
    expect(b.ok).toBe(false)
    expect(b.schluessel).toBe('ungueltig')
  })

  it('Secretary ohne Messwerte-Weg: erreichbar, Schlüssel nicht vorab prüfbar, trotzdem ok', async () => {
    const { fetchImpl } = attrappe({
      '/api/health/live': { status: 200 },
      '/api/metrics?limit=1': { status: 404 },
      '/api/health/': { status: 200, body: { status: 'degraded' } },
    })
    const b = await pruefeSecretaryVerbindung(eigene({ useCustomConfig: true, apiUrl: 'https://s.example.org/api', apiKey: 'k' }), fetchImpl)
    expect(b).toMatchObject({ ok: true, schluessel: 'nicht-pruefbar', dienste: 'degraded' })
  })

  it('nicht erreichbar: Ursache in der Meldung, keine weiteren Aufrufe', async () => {
    const { fetchImpl, aufrufe } = attrappe({ '/api/health/live': new Error('fetch failed') })
    const b = await pruefeSecretaryVerbindung(eigene({ useCustomConfig: true, apiUrl: 'https://s.example.org/api', apiKey: 'k' }), fetchImpl)
    expect(b).toMatchObject({ ok: false, erreichbar: false })
    expect(b.meldungen[0]).toContain('nicht erreichbar')
    expect(aufrufe).toHaveLength(1)
  })

  it('ohne eigene Verbindung gilt die Umgebung der Anwendung', async () => {
    process.env.SECRETARY_SERVICE_URL = 'https://env.example.org/api'
    const { fetchImpl } = attrappe({ '/api/health/live': { status: 200 }, '/api/health/': { status: 200, body: { status: 'healthy' } } })
    const b = await pruefeSecretaryVerbindung(eigene({ useCustomConfig: false }), fetchImpl)
    expect(b).toMatchObject({ quelle: 'env', adresse: 'https://env.example.org/api', schluessel: 'fehlt', ok: false })
  })
})
