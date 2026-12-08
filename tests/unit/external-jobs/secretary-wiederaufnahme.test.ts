/**
 * Aus PR #598 (E10 Punkt 5, 08.12.2026), Welle T2: Nach einem Abbruch auf dem direkten Weg holt der
 * naechste Start das Ergebnis beim Secretary ab, statt die Datei neu zu
 * senden — solange der Secretary den Auftrag noch fuehrt. Sonst neu senden,
 * mit Grund im Protokoll. Der Secretary ist ein Fetch-Stummel in der Form
 * seiner Routen `GET /api/jobs/<id>` und `GET /api/jobs/<id>/stream`.
 * Seit T2 kann der Merker einen Abholschluessel tragen (Auftrag mit Ticket);
 * der passt nie zum Dienst-Schluessel. Den Weg mit Ticket prueft
 * `secretary-vom-geraet.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ rueckrufe: [] as unknown[], rueckrufOk: true }))
vi.mock('@/lib/external-jobs/offline-callback', async (orig) => ({
  ...(await orig<object>()),
  postToSelfCallback: async (_jobId: string, body: unknown) => {
    h.rueckrufe.push(body)
    return { ok: h.rueckrufOk, status: h.rueckrufOk ? 200 : 500 }
  },
}))

import { gemerktenAuftragAbholen, type AbholenEingaben, type WiederaufnahmeSpeicher } from '@/lib/external-jobs/secretary-wiederaufnahme-start'
import {
  gemerkterSecretaryAuftrag,
  secretaryAuftragWiederaufnehmen,
  wiederaufnahmeMerken,
} from '@/lib/external-jobs/secretary-wiederaufnahme'

const BASIS = 'https://secretary.example.org'
const OVERRIDE = { overrideBaseUrl: BASIS, overrideApiKey: 'sk-test-1' }
let secretary: { status: number | 'weg'; jobStatus?: string } = { status: 200, jobStatus: 'completed' }
const abfragen: string[] = []

function jobMit(merker: unknown) {
  return { job_type: 'pdf', parameters: { timings: { secretary: { wiederaufnahme: merker } } } }
}
const gemerkt = () => jobMit(wiederaufnahmeMerken('job-abc123', `${BASIS}/`).wiederaufnahme)

function sseAntwort(): Response {
  const ereignis = { phase: 'completed', job: { id: 'job-abc123' }, data: { results: { extracted_text: 'Hallo', pages_archive_url: '/x.zip' } } }
  return new Response(`event: completed\ndata: ${JSON.stringify(ereignis)}\n\n`, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
}

beforeEach(() => {
  secretary = { status: 200, jobStatus: 'completed' }
  abfragen.length = 0
  h.rueckrufe.length = 0
  h.rueckrufOk = true
  vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL) => {
    const adresse = String(url)
    abfragen.push(adresse)
    if (secretary.status === 'weg') throw new TypeError('fetch failed')
    if (adresse.endsWith('/stream')) return sseAntwort()
    return new Response(JSON.stringify({ status: 'success', data: { status: secretary.jobStatus } }), { status: secretary.status })
  }))
})

afterEach(() => vi.unstubAllGlobals())

describe('Merker am Auftrag', () => {
  it('ohne, unlesbar, gueltig', () => {
    expect(gemerkterSecretaryAuftrag({ parameters: {} })).toBeNull()
    expect(gemerkterSecretaryAuftrag(jobMit(null))).toBeNull()
    expect(gemerkterSecretaryAuftrag(jobMit({ secretaryJobId: '../etc', basis: BASIS, gemerktAm: 'x' }))).toBe('unlesbar')
    expect(gemerkterSecretaryAuftrag(gemerkt())).toMatchObject({ secretaryJobId: 'job-abc123', basis: BASIS })
    expect(gemerkterSecretaryAuftrag(jobMit({ secretaryJobId: 'job-1', basis: BASIS, gemerktAm: 'x', abholschluessel: 'kurz' }))).toBe('unlesbar')
    const mitSchluessel = jobMit(wiederaufnahmeMerken('job-1', BASIS, 'k'.repeat(43)).wiederaufnahme)
    expect(gemerkterSecretaryAuftrag(mitSchluessel)).toMatchObject({ abholschluessel: 'k'.repeat(43) })
  })
})

describe('Wiederaufnehmen', () => {
  it('fertiger Auftrag: Ergebnis aus dem Strom, nichts neu gesendet', async () => {
    const r = await secretaryAuftragWiederaufnehmen(gemerkt(), OVERRIDE)
    expect(r).toEqual({ art: 'abgeholt', secretaryJobId: 'job-abc123', results: { extracted_text: 'Hallo', pages_archive_url: '/x.zip' } })
    expect(abfragen).toEqual([`${BASIS}/api/jobs/job-abc123`, `${BASIS}/api/jobs/job-abc123/stream`])
  })

  it('laufender Auftrag wird abgewartet', async () => {
    secretary.jobStatus = 'processing'
    expect((await secretaryAuftragWiederaufnehmen(gemerkt(), OVERRIDE)).art).toBe('abgeholt')
  })

  it.each([
    [{ status: 404 }, 'nicht-mehr-da'],
    [{ status: 200, jobStatus: 'failed' }, 'gescheitert'],
  ] as const)('Secretary %o: neu senden (%s)', async (stand, grund) => {
    secretary = { ...stand }
    expect(await secretaryAuftragWiederaufnehmen(gemerkt(), OVERRIDE)).toMatchObject({ art: 'neu', grund })
  })

  it('Merker mit Abholschluessel (Ticket): nicht mit dem Dienst-Schluessel abholen', async () => {
    const r = await secretaryAuftragWiederaufnehmen(jobMit(wiederaufnahmeMerken('job-1', BASIS, 'k'.repeat(43)).wiederaufnahme), OVERRIDE)
    expect(r).toMatchObject({ art: 'neu', grund: 'anderer-zugang' })
    expect(abfragen).toHaveLength(0)
  })

  it('anderer Secretary: neu senden, ohne ihn zu fragen', async () => {
    const r = await secretaryAuftragWiederaufnehmen(gemerkt(), { ...OVERRIDE, overrideBaseUrl: 'https://anderer.example.org' })
    expect(r).toMatchObject({ art: 'neu', grund: 'anderer-secretary' })
    expect(abfragen).toHaveLength(0)
  })

  it('Secretary nicht erreichbar: Fehler statt neu senden; unbekannter Status: Fehler', async () => {
    secretary = { status: 'weg' }
    await expect(secretaryAuftragWiederaufnehmen(gemerkt(), OVERRIDE)).rejects.toThrow(/nicht erreichbar/)
    secretary = { status: 200, jobStatus: 'verschollen' }
    await expect(secretaryAuftragWiederaufnehmen(gemerkt(), OVERRIDE)).rejects.toThrow(/Unbekannter Status/)
  })
})

describe('In der Start-Route', () => {
  function speicher() {
    const zeiten: Array<Record<string, unknown>> = []
    const ereignisse: Array<Record<string, unknown>> = []
    const repo: WiederaufnahmeSpeicher = {
      setSecretaryTiming: async (_id, patch) => { zeiten.push(patch) },
      traceAddEvent: async (_id, e) => { ereignisse.push(e.attributes) },
      updateStep: async () => undefined,
    }
    return { repo, zeiten, ereignisse }
  }
  const eingaben = (repo: WiederaufnahmeSpeicher, job: AbholenEingaben['job'] = gemerkt()) => ({ jobId: 'ks-1', job, repo, override: OVERRIDE, extractStepName: 'extract_pdf', onProgress: () => undefined })

  it('abgeholt: an die Rueckruf-Route, danach Merker vergessen', async () => {
    const { repo, zeiten, ereignisse } = speicher()
    expect(await gemerktenAuftragAbholen(eingaben(repo))).toEqual({ abgeholt: true, secretaryJobId: 'job-abc123' })
    expect(h.rueckrufe[0]).toMatchObject({ phase: 'completed', data: { extracted_text: 'Hallo' } })
    expect(ereignisse).toEqual([{ ergebnis: 'abgeholt', secretaryJobId: 'job-abc123' }])
    expect(zeiten).toEqual([{ wiederaufnahme: null }])
  })

  it('Rueckruf-Route nimmt nicht an: Merker bleibt fuer den naechsten Start', async () => {
    h.rueckrufOk = false
    const { repo, zeiten } = speicher()
    await gemerktenAuftragAbholen(eingaben(repo))
    expect(zeiten).toEqual([])
  })

  it('nicht mehr da: Grund ins Protokoll, Merker weg, neu senden', async () => {
    secretary = { status: 404 }
    const { repo, zeiten, ereignisse } = speicher()
    expect(await gemerktenAuftragAbholen(eingaben(repo))).toEqual({ abgeholt: false })
    expect(ereignisse).toEqual([{ ergebnis: 'neu-senden', grund: 'nicht-mehr-da', secretaryJobId: 'job-abc123' }])
    expect(zeiten).toEqual([{ wiederaufnahme: null }])
    expect(h.rueckrufe).toHaveLength(0)
  })

  it('ohne Merker: still neu senden, nichts gefragt, nichts protokolliert', async () => {
    const { repo, zeiten, ereignisse } = speicher()
    expect(await gemerktenAuftragAbholen(eingaben(repo, { job_type: 'pdf', parameters: {} }))).toEqual({ abgeholt: false })
    expect([abfragen, zeiten, ereignisse]).toEqual([[], [], []])
  })
})
