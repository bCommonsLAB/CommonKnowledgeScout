/**
 * Welle H4b-3: Die Vorlage (`/api/transformer/template`) eines Auftrags auf
 * dem Geraet geht mit einem Ticket der Web-Instanz an den Secretary (seit
 * Secretary-T1b sofort). Gesperrte Optionen gehen nie mit, auch nicht als
 * `null`; der Koerper geht mit fester Laenge; der Dienst-Schluessel dieser
 * Instanz und die Korrelations-Kopfzeilen bleiben weg.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/templates/template-service', () => ({ serializeTemplateWithoutCreation: vi.fn((s: string) => s) }))
const verbrauch = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('@/lib/verbrauch/erschliessung-erfassen', () => ({ erfasseVerbrauchAusAntwort: verbrauch }))

import { callTemplateTransform } from '@/lib/secretary/adapter'
import { HttpError } from '@/lib/utils/fetch-with-timeout'
import { pruefeOhneGesperrteOptionen, transformerSenderVomGeraet, type TransformerDienste } from '@/lib/external-jobs/transformer-vom-geraet'
import { WebInstanzFehler } from '@/lib/verbindung/fern-lesen'

const ORT = { adresse: 'https://web.example.org', libraryId: 'buero' }
const SEC = 'https://secretary.example.org/api'
interface Anfrage { url: string; kopf: Record<string, string>; koerper: string }
let anfragen: Anfrage[] = []
let antwort: () => Response

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ticketHolen = vi.fn(async () => ({ ticket: 'cGF5bG9hZA.c2ln', adresse: SEC, ablauf: 1 }))
const dienste = (mehr: Partial<TransformerDienste> = {}): Partial<TransformerDienste> => ({
  wegFuer: vi.fn(async (ort) => ({ art: 'ticket-web-instanz' as const, ort })),
  ticketHolen,
  ...mehr,
})

beforeEach(() => {
  anfragen = []
  ticketHolen.mockClear()
  verbrauch.mockClear()
  antwort = () => json(200, { status: 'success', data: { structured_data: { title: 'T' } } })
  vi.stubEnv('SECRETARY_SERVICE_API_KEY', 'sk-dieser-instanz')
  vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const body = init?.body
    anfragen.push({ url: String(url), kopf: { ...(init?.headers as Record<string, string>) }, koerper: body instanceof Uint8Array ? Buffer.from(body).toString('utf8') : String(body) })
    return antwort()
  }))
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const KORRELATION = { 'X-Library-Id': 'buero', 'X-Job-Id': 'job-1', 'X-Source-Item-Id': 'b64u:QsO8cm8vVmVydHJhZy5wZGY' }

function vorlage(geraetSenden?: (k: string, h: Record<string, string>) => Promise<Response>) {
  return callTemplateTransform({
    url: 'http://nie.invalid/api/transformer/template', text: 'Hallo', targetLanguage: 'de', templateContent: '---\ntitle: x\n---',
    useCache: false, apiKey: 'sk-dieser-instanz', correlationHeaders: KORRELATION, geraetSenden,
  })
}

describe('callTemplateTransform mit geraetSenden', () => {
  it('Ticket ueber die Leitung, feste Laenge, ohne gesperrte Optionen, ohne Schluessel und Korrelation', async () => {
    const beiWeg = vi.fn()
    const sender = transformerSenderVomGeraet({ ort: ORT, auftrag: 'job-1', pfad: '/api/transformer/template', beiWeg, dienste: dienste() })
    const res = await vorlage(sender)
    expect(res.ok).toBe(true)
    expect(anfragen).toHaveLength(1)
    const [a] = anfragen
    expect(a.url).toBe(`${SEC}/transformer/template`)
    expect(a.kopf['X-Secretary-Ticket']).toBe('cGF5bG9hZA.c2ln')
    expect(a.kopf['Content-Length']).toBe(String(Buffer.byteLength(a.koerper)))
    expect(a.kopf.Authorization).toBeUndefined()
    expect(a.kopf['X-Secretary-Api-Key']).toBeUndefined()
    for (const k of Object.keys(KORRELATION)) expect(a.kopf[k]).toBeUndefined()
    const koerper = JSON.parse(a.koerper) as Record<string, unknown>
    for (const k of ['callback_url', 'callback_token', 'wait_ms', 'url']) expect(koerper).not.toHaveProperty(k)
    expect(koerper).toMatchObject({ text: 'Hallo', use_cache: false, target_language: 'de' })
    expect(ticketHolen).toHaveBeenCalledWith(ORT, { auftrag: 'job-1', pfad: '/api/transformer/template', dateiGroesse: Buffer.byteLength(a.koerper) })
    expect(beiWeg).toHaveBeenCalledWith({ art: 'ticket-web-instanz', adresse: SEC })
    // Verbrauch wie im direkten Weg, mit den Kennungen des Auftrags.
    expect(verbrauch).toHaveBeenCalledWith(res, KORRELATION, 'transformation')
  })

  it('Secretary lehnt das Ticket ab: HttpError mit seiner Meldung', async () => {
    antwort = () => json(401, { status: 'error', error: { code: 'TICKET_EXPIRED', message: 'Ticket abgelaufen' } })
    const fehler = await vorlage(transformerSenderVomGeraet({ ort: ORT, auftrag: 'job-1', pfad: '/api/transformer/template', dienste: dienste() })).catch((e: unknown) => e)
    expect(fehler).toBeInstanceOf(HttpError)
    expect(fehler).toMatchObject({ status: 401 })
    expect(String((fehler as Error).message)).toMatch(/Ticket abgelaufen/)
  })

  it('Web-Instanz verweigert das Ticket: Fehler, nichts gesendet', async () => {
    ticketHolen.mockRejectedValueOnce(new WebInstanzFehler('kein-zugriff', 'Mitgestalten ist Besitzerin und Co-Creators vorbehalten.'))
    const sender = transformerSenderVomGeraet({ ort: ORT, auftrag: 'job-1', pfad: '/api/transformer/template', dienste: dienste() })
    await expect(vorlage(sender)).rejects.toThrow(/Mitgestalten/)
    expect(anfragen).toHaveLength(0)
  })

  it('eigener Secretary: dessen Schluessel, kein Ticket', async () => {
    const wegFuer = vi.fn(async () => ({ art: 'eigener-secretary' as const, adresse: 'https://buero.example.org', schluessel: 'sk-buero' }))
    await vorlage(transformerSenderVomGeraet({ ort: ORT, auftrag: 'job-1', pfad: '/api/transformer/template', dienste: dienste({ wegFuer }) }))
    expect(ticketHolen).not.toHaveBeenCalled()
    expect(anfragen[0].url).toBe('https://buero.example.org/api/transformer/template')
    expect(anfragen[0].kopf).toMatchObject({ Authorization: 'Bearer sk-buero', 'X-Secretary-Api-Key': 'sk-buero' })
  })

  it('ohne geraetSenden bleibt der direkte Weg unveraendert (Rueckruf-Felder, Schluessel, Korrelation)', async () => {
    const { fetchWithTimeout } = await import('@/lib/utils/fetch-with-timeout')
    expect(typeof fetchWithTimeout).toBe('function')
    await vorlage()
    expect(anfragen[0].url).toBe('http://nie.invalid/api/transformer/template')
    expect(anfragen[0].kopf).toMatchObject({ ...KORRELATION, Authorization: 'Bearer sk-dieser-instanz' })
    expect(JSON.parse(anfragen[0].koerper)).toMatchObject({ callback_url: null, wait_ms: 0 })
  })
})

describe('pruefeOhneGesperrteOptionen', () => {
  it.each(['callback_url', 'callback_token', 'wait_ms', 'url'])('%s im Koerper (auch null): Fehler vor dem Ticket', async (name) => {
    expect(() => pruefeOhneGesperrteOptionen(JSON.stringify({ text: 'x', [name]: null }), '/api/transformer/template')).toThrow(name)
    const sender = transformerSenderVomGeraet({ ort: ORT, auftrag: 'job-1', pfad: '/api/transformer/chat', dienste: dienste() })
    await expect(sender(JSON.stringify({ [name]: 'x' }), {})).rejects.toThrow(name)
    expect(ticketHolen).not.toHaveBeenCalled()
  })

  it('kein JSON-Objekt: Fehler', () => {
    expect(() => pruefeOhneGesperrteOptionen('[1]', '/api/transformer/text')).toThrow(/JSON-Objekt/)
    expect(() => pruefeOhneGesperrteOptionen('x', '/api/transformer/text')).toThrow(/kein JSON/)
  })
})
