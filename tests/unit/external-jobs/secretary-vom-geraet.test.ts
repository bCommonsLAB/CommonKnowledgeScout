/**
 * Welle T2: Das Geraet ruft den Secretary mit einem Ticket der Web-Instanz
 * (oder dem eigenen Secretary des Bueros) und holt das Ergebnis selbst ab.
 * Der Secretary ist ein Fetch-Stummel in der Form seiner T1-Routen: POST mit
 * `X-Secretary-Ticket`, 202 mit `job.id` und `abholschluessel`, Status mit
 * `abholung.teile`, Teile und DELETE mit `X-Secretary-Job-Key`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SecretaryGeraetFehler } from '@/lib/external-jobs/secretary-geraet-anfrage'
import { secretaryVomGeraet, type SecretaryVomGeraetEingaben } from '@/lib/external-jobs/secretary-vom-geraet'
import { wiederaufnahmeMerken } from '@/lib/external-jobs/secretary-wiederaufnahme'
import { WebInstanzFehler } from '@/lib/verbindung/fern-lesen'

const SEC = 'https://secretary.example.org'
const ORT = { adresse: 'https://web.example.org', libraryId: 'lib-1' }
const ABHOL = 'a'.repeat(43)
const TEIL = '/api/office/jobs/job-9/markdown'

interface Anfrage { url: string; methode: string; kopf: Record<string, string>; laenge: number }
let anfragen: Anfrage[] = []
let post: { status: number; body: unknown } = { status: 200, body: { status: 'success', data: { transcription: { text: 'Hallo' } } } }
let staende: string[] = []
let loeschStatus = 200
const ticketHolen = vi.fn(async () => ({ ticket: 'cGF5bG9hZA.c2ln', adresse: SEC, ablauf: 1 }))

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(() => {
  anfragen = []
  staende = ['processing', 'completed']
  loeschStatus = 200
  post = { status: 200, body: { status: 'success', data: { transcription: { text: 'Hallo' } } } }
  ticketHolen.mockClear()
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const methode = init?.method ?? 'GET'
    const body = init?.body
    anfragen.push({ url: String(url), methode, kopf: { ...(init?.headers as Record<string, string>) }, laenge: body instanceof Uint8Array ? body.length : 0 })
    const pfad = new URL(String(url)).pathname
    if (methode === 'POST') return json(post.status, post.body)
    if (methode === 'DELETE') return json(loeschStatus, {})
    if (pfad === '/api/jobs/job-9') {
      const status = staende.shift() ?? 'completed'
      const fertig = status === 'completed' || status === 'failed'
      return json(200, {
        status: 'success',
        data: { status, progress: { percent: 40, message: 'liest' }, results: { structured_data: { text: 'T' } }, error: status === 'failed' ? { code: 'X', message: 'kaputt' } : undefined },
        abholung: { teile: status === 'completed' ? [TEIL] : [], loeschen_nach_abholen: fertig },
      })
    }
    if (pfad === TEIL) return new Response('# Markdown', { status: 200, headers: { 'Content-Type': 'text/markdown' } })
    return json(404, {})
  }))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const datei = { name: 'bericht "1".docx', typ: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', inhalt: new Uint8Array(5000) }
const mitTicket = (mehr: Partial<SecretaryVomGeraetEingaben> = {}): SecretaryVomGeraetEingaben => ({
  weg: { art: 'ticket-web-instanz', ort: ORT }, auftrag: 'ks-job-1', pfad: '/api/imageocr/process', datei,
  felder: { target_language: 'de' }, ticketHolen, warten: { intervallMs: 1, schlafen: async () => undefined }, ...mehr,
})

describe('Route ohne Auftrag', () => {
  it('Ticket ueber die Leitung, feste Laenge, kein Dienst-Schluessel; Ergebnis direkt', async () => {
    const r = await secretaryVomGeraet(mitTicket())
    expect(r).toMatchObject({ art: 'sofort', weg: { art: 'ticket-web-instanz', adresse: SEC }, antwort: { data: { transcription: { text: 'Hallo' } } } })
    expect(ticketHolen).toHaveBeenCalledWith(ORT, { auftrag: 'ks-job-1', pfad: '/api/imageocr/process', dateiGroesse: 5000 })
    const [senden] = anfragen
    expect(senden.url).toBe(`${SEC}/api/imageocr/process`)
    expect(senden.kopf['X-Secretary-Ticket']).toBe('cGF5bG9hZA.c2ln')
    expect(senden.kopf['Content-Length']).toBe(String(senden.laenge))
    expect(senden.laenge).toBeGreaterThan(5000)
    expect(senden.laenge).toBeLessThan(5000 + 64 * 1024)
    expect(senden.kopf.Authorization).toBeUndefined()
    expect(anfragen).toHaveLength(1)
  })

  it('Rueckruf und Warten sind mit Ticket verboten, noch vor dem Ticket', async () => {
    await expect(secretaryVomGeraet(mitTicket({ felder: { callback_url: 'x' } }))).rejects.toThrow(/callback_url/)
    expect(ticketHolen).not.toHaveBeenCalled()
  })

  it('Web-Instanz verweigert das Ticket: Fehler, nichts gesendet', async () => {
    ticketHolen.mockRejectedValueOnce(new WebInstanzFehler('kein-zugriff', 'Mitgestalten ist Besitzerin und Co-Creators vorbehalten.'))
    await expect(secretaryVomGeraet(mitTicket())).rejects.toThrow(/Mitgestalten/)
    expect(anfragen).toHaveLength(0)
  })

  it.each([
    [401, 'TICKET_EXPIRED', /abgelaufen.*TICKET_EXPIRED/],
    [403, 'FORBIDDEN', /verweigert/],
    [409, 'JOB_STILL_RUNNING', /läuft beim Secretary noch/],
    [411, 'TICKET_LENGTH_REQUIRED', /Länge der Anfrage/],
    [413, 'TICKET_TOO_LARGE', /größer, als das Ticket erlaubt/],
  ])('Secretary %i: laut mit Klartext und Code', async (status, code, text) => {
    post = { status, body: { status: 'error', error: { code, message: 'nein' } } }
    const fehler = await secretaryVomGeraet(mitTicket()).catch((e: unknown) => e)
    expect(fehler).toBeInstanceOf(SecretaryGeraetFehler)
    expect(fehler).toMatchObject({ status, code })
    expect((fehler as Error).message).toMatch(text)
  })
})

describe('Route mit Auftrag', () => {
  beforeEach(() => {
    post = { status: 202, body: { status: 'accepted', job: { id: 'job-9' }, abholschluessel: ABHOL, webhook: null } }
  })

  it('merkt Nummer, Schluessel und Weg, wartet, holt Teile mit Abholschluessel, loescht', async () => {
    const patches: Array<Record<string, unknown>> = []
    const fortschritt: number[] = []
    const r = await secretaryVomGeraet(mitTicket({ pfad: '/api/office/process', beiAuftragsnummer: async (p) => { patches.push(p) }, onProgress: (p) => fortschritt.push(p) }))
    expect(r).toMatchObject({ art: 'auftrag', secretaryJobId: 'job-9', wiederaufgenommen: false, weg: { art: 'ticket-web-instanz', adresse: SEC } })
    if (r.art !== 'auftrag') throw new Error('Auftrag erwartet')
    expect(new TextDecoder().decode(r.abholung.teile[0].inhalt)).toBe('# Markdown')
    expect(r.abholung).toMatchObject({ daten: { status: 'completed' }, loeschung: { art: 'vom-geraet-geloescht' } })
    expect(patches[0]).toMatchObject({ wiederaufnahme: { secretaryJobId: 'job-9', basis: SEC, abholschluessel: ABHOL }, weg: { art: 'ticket-web-instanz', adresse: SEC } })
    expect(fortschritt).toEqual([40])
    const abholen = anfragen.slice(1)
    expect(abholen.map((a) => `${a.methode} ${new URL(a.url).pathname}`)).toEqual(['GET /api/jobs/job-9', 'GET /api/jobs/job-9', `GET ${TEIL}`, 'DELETE /api/jobs/job-9'])
    for (const a of abholen) expect(a.kopf).toEqual({ 'X-Secretary-Job-Key': ABHOL })
  })

  it('schon nach dem Abholen geloescht (401 beim DELETE): steht so im Ergebnis', async () => {
    loeschStatus = 401
    const r = await secretaryVomGeraet(mitTicket({ pfad: '/api/pdf/process' }))
    expect(r.art === 'auftrag' && r.abholung.loeschung).toEqual({ art: 'vom-secretary-geloescht' })
  })

  it('gescheiterter Auftrag: geloescht und laut', async () => {
    staende = ['failed']
    await expect(secretaryVomGeraet(mitTicket({ pfad: '/api/pdf/process' }))).rejects.toThrow(/gescheitert: X: kaputt/)
    expect(anfragen.at(-1)?.methode).toBe('DELETE')
  })

  it('ohne Abholschluessel in der Antwort: Fehler', async () => {
    post = { status: 202, body: { status: 'accepted', job: { id: 'job-9' } } }
    await expect(secretaryVomGeraet(mitTicket({ pfad: '/api/pdf/process' }))).rejects.toThrow(/keinen Abholschlüssel/)
  })

  it('Wiederaufnahme: gemerkter Auftrag wird mit dem Abholschluessel abgeholt, nichts neu gesendet', async () => {
    const job = { parameters: { timings: { secretary: wiederaufnahmeMerken('job-9', SEC, ABHOL) } } }
    const r = await secretaryVomGeraet(mitTicket({ pfad: '/api/pdf/process', job }))
    expect(r).toMatchObject({ art: 'auftrag', wiederaufgenommen: true, weg: { adresse: SEC } })
    expect(ticketHolen).not.toHaveBeenCalled()
    expect(anfragen.some((a) => a.methode === 'POST')).toBe(false)
  })

  it('Merker vom eigenen Secretary passt nicht zum Ticket: neu senden mit Grund', async () => {
    const job = { parameters: { timings: { secretary: wiederaufnahmeMerken('job-9', SEC) } } }
    const r = await secretaryVomGeraet(mitTicket({ pfad: '/api/pdf/process', job }))
    expect(r).toMatchObject({ wiederaufgenommen: false, neuGesendetWeil: 'anderer-zugang' })
    expect(ticketHolen).toHaveBeenCalledTimes(1)
  })
})

describe('Audio und Video seit Secretary T1b (H4b-3)', () => {
  it('mit Ticket ein Auftrag: 202, Abholschluessel, Status abfragen, loeschen', async () => {
    post = { status: 202, body: { status: 'accepted', job: { id: 'job-9' }, abholschluessel: ABHOL } }
    for (const pfad of ['/api/audio/process', '/api/video/process'] as const) {
      anfragen = []
      staende = ['completed']
      const r = await secretaryVomGeraet(mitTicket({ pfad }))
      expect(r).toMatchObject({ art: 'auftrag', secretaryJobId: 'job-9', weg: { art: 'ticket-web-instanz' } })
      expect(anfragen.map((a) => a.methode)).toContain('DELETE')
    }
  })

  it('beim eigenen Secretary (Dienst-Schluessel) weiter sofort', async () => {
    const r = await secretaryVomGeraet(mitTicket({ weg: { art: 'eigener-secretary', adresse: SEC, schluessel: 'sk' }, pfad: '/api/audio/process' }))
    expect(r).toMatchObject({ art: 'sofort', antwort: { data: { transcription: { text: 'Hallo' } } } })
    expect(anfragen).toHaveLength(1)
  })

  it('Text-Routen nehmen hier keine Datei an', async () => {
    await expect(secretaryVomGeraet(mitTicket({ pfad: '/api/transformer/template' }))).rejects.toThrow(/transformerSenderVomGeraet/)
    expect(ticketHolen).not.toHaveBeenCalled()
  })
})

describe('Eigener Secretary', () => {
  it('kein Ticket, Dienst-Schluessel, kein Loeschen; der Weg steht im Ergebnis', async () => {
    post = { status: 202, body: { status: 'accepted', job: { id: 'job-9' } } }
    const r = await secretaryVomGeraet(mitTicket({ weg: { art: 'eigener-secretary', adresse: 'https://buero.example.org/api', schluessel: 'sk-buero' }, pfad: '/api/pdf/process' }))
    expect(ticketHolen).not.toHaveBeenCalled()
    expect(r).toMatchObject({ art: 'auftrag', weg: { art: 'eigener-secretary', adresse: 'https://buero.example.org/api' } })
    expect(r.art === 'auftrag' && r.abholung.loeschung).toEqual({ art: 'nicht-vorgesehen' })
    expect(anfragen[0].url).toBe('https://buero.example.org/api/pdf/process')
    expect(anfragen[0].kopf).toMatchObject({ Authorization: 'Bearer sk-buero' })
    expect(anfragen[0].kopf['X-Secretary-Ticket']).toBeUndefined()
    expect(anfragen.some((a) => a.methode === 'DELETE')).toBe(false)
  })
})
