/**
 * Welle K1: Messwerte des Secretary lesen (`GET /api/metrics`).
 */

import { describe, expect, it, vi } from 'vitest'
import { leseSecretaryMesswerte, messwerteQuery } from '@/lib/secretary/metrics'

vi.mock('@/lib/env', () => ({
  getSecretaryConfig: () => ({ baseUrl: 'https://s.example/api', apiKey: 'key' }),
}))

const SUMME = {
  requests: 1, total_tokens: 1200, cost: 0.012, cost_currency: 'USD', cost_status: 'known',
  cost_status_counts: { known: 1, partial: 0, unknown: 0, cache: 0 },
}
const FILTER = { library_id: 'lib-1', job_id: null, from: null, to: null, processor: null }

function antwort(body: unknown, status = 200): typeof fetch {
  return vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch
}

describe('messwerteQuery', () => {
  it('sendet nur, was angegeben ist', () => {
    expect(messwerteQuery({ libraryId: 'lib-1' })).toBe('library_id=lib-1')
    expect(messwerteQuery({ libraryId: 'lib-1', jobId: 'job-1', from: '2026-11-01', to: '2026-12-01', processor: 'pdf', includeEntries: true, limit: 50, offset: 0 }))
      .toBe('library_id=lib-1&job_id=job-1&from=2026-11-01&to=2026-12-01&processor=pdf&include_entries=true&limit=50&offset=0')
  })
})

describe('leseSecretaryMesswerte', () => {
  it('ruft die Route mit Auth und gibt die Daten zurueck', async () => {
    const fetchImpl = antwort({ status: 'success', data: { filter: FILTER, totals: SUMME, groups: [{ ...SUMME, processor: 'pdf', models: ['mistral-ocr-latest'] }] } })
    const daten = await leseSecretaryMesswerte({ libraryId: 'lib-1', fetchImpl })
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, { headers: Record<string, string> }]
    expect(url).toBe('https://s.example/api/metrics?library_id=lib-1')
    expect(init.headers.Authorization).toBe('Bearer key')
    expect(daten.groups[0].processor).toBe('pdf')
    expect(daten.entries).toBeUndefined()
  })

  it('`cost: null` bleibt null — kein Preis wird ergaenzt', async () => {
    const ohnePreis = { ...SUMME, cost: null, cost_status: 'unknown', cost_status_counts: { known: 0, partial: 0, unknown: 1, cache: 0 } }
    const daten = await leseSecretaryMesswerte({ libraryId: 'lib-1', fetchImpl: antwort({ status: 'success', data: { filter: FILTER, totals: ohnePreis, groups: [] } }) })
    expect(daten.totals.cost).toBeNull()
    expect(daten.totals.cost_status).toBe('unknown')
  })

  it('nimmt den eigenen Secretary der Library, wenn einer genannt ist', async () => {
    const fetchImpl = antwort({ status: 'success', data: { filter: FILTER, totals: SUMME, groups: [] } })
    await leseSecretaryMesswerte({ libraryId: 'lib-1', overrideBaseUrl: 'http://localhost:5001/api/', overrideApiKey: 'eigen', fetchImpl })
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, { headers: Record<string, string> }]
    expect(url).toBe('http://localhost:5001/api/metrics?library_id=lib-1')
    expect(init.headers['X-Secretary-Api-Key']).toBe('eigen')
  })

  it('aelterer Secretary ohne die Route: benannter Fehler', async () => {
    await expect(leseSecretaryMesswerte({ libraryId: 'lib-1', fetchImpl: antwort({}, 404) })).rejects.toThrow(/Welle K1/)
  })

  it('reicht Code und Meldung des Secretary durch', async () => {
    const fetchImpl = antwort({ status: 'error', error: { code: 'INVALID_TIME', message: "Parameter 'from' ist kein ISO-8601-Zeitpunkt" } }, 400)
    await expect(leseSecretaryMesswerte({ libraryId: 'lib-1', from: 'gestern', fetchImpl })).rejects.toThrow(/\[INVALID_TIME\].*ISO-8601/)
  })

  it('wirft bei unerwartetem Aufbau statt eine leere Summe zu liefern', async () => {
    await expect(leseSecretaryMesswerte({ libraryId: 'lib-1', fetchImpl: antwort({ status: 'success', data: { filter: FILTER, groups: [] } }) }))
      .rejects.toThrow(/nicht den erwarteten Aufbau \(data\.totals/)
    const fremderStatus = { ...SUMME, cost_status: 'geschaetzt' }
    await expect(leseSecretaryMesswerte({ libraryId: 'lib-1', fetchImpl: antwort({ status: 'success', data: { filter: FILTER, totals: fremderStatus, groups: [] } }) }))
      .rejects.toThrow(/cost_status/)
  })
})
