/**
 * Welle T2, Geraete-Seite: Welcher Secretary einen Auftrag einer verbundenen
 * Library ausfuehrt. Normalfall Ticket der Web-Instanz (ueber die Leitung),
 * mit von Hand eingetragenem eigenem Secretary dieser (aus PR #598). Den
 * Schluessel des eigenen sieht die Oberflaeche nie; ohne Verbindung gibt es
 * weder Eintrag noch Weg.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db/postgres', () => ({ getDatenbank: async () => ({ db: 'pglite-db' }) }))

import { fernText } from '@/lib/geraete/fern-daten'
import { BRUECKE_SCHLUESSEL, type GeraeteBruecke } from '@/lib/verbindung/geraete-bruecke'
import { secretaryHandEintragen, secretaryHandEntfernen, SecretaryHandFehler } from '@/lib/verbindung/secretary-hand'
import { secretaryWegFuer, ticketUeberLeitung } from '@/lib/verbindung/secretary-weg'
import { leseVerbindung, schreibeVerbindung } from '@/lib/verbindung/verbindung-ablage'
import { GET as handGET, PUT as handPUT } from '@/app/api/verbindung/secretary/route'

const WEB = 'https://web.example.org'
const ORT = { adresse: WEB, libraryId: 'fern-1' }
const HAND = 'sk-buero-eigen-333333'
const GERAET = `ksg_${'a'.repeat(64)}`
let protokoll: string[] = []
let antwortDerWebInstanz: { status: number; body: unknown } = { status: 200, body: {} }
const gesendet: Array<{ aufruf: string; argumente: Record<string, unknown> }> = []
let bruecke: GeraeteBruecke

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'postgres')
  vi.stubEnv('KS_AUTH_MODE', 'lokal')
  protokoll = []
  gesendet.length = 0
  antwortDerWebInstanz = { status: 200, body: { ok: true, ticket: 'cGF5bG9hZA.c2ln', adresse: 'https://secretary.example.org', ablauf: 1_800_000_000 } }
  for (const art of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, art).mockImplementation((...args: unknown[]) => { protokoll.push(JSON.stringify(args)) })
  }
  vi.stubGlobal('fetch', vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    gesendet.push(JSON.parse(String(init?.body)) as { aufruf: string; argumente: Record<string, unknown> })
    return new Response(fernText(antwortDerWebInstanz.body), { status: antwortDerWebInstanz.status, headers: { 'Content-Type': 'application/json' } })
  }))
  let inhalt: string | null = null
  bruecke = {
    ablageSicher: () => true,
    ablageLesen: async () => inhalt,
    ablageSchreiben: async (s: string) => { inhalt = s },
    ablageLoeschen: async () => { inhalt = null },
    anmeldeFenster: async () => { throw new Error('nicht gebraucht') },
  }
  ;(globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL] = bruecke
  await schreibeVerbindung(bruecke, { fassung: 1, adresse: WEB, kennung: 'geraet-1', geraetName: 'Rechner', schluessel: GERAET, verbundenAm: '2026-12-08T10:00:00.000Z' })
})

afterEach(() => {
  delete (globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL]
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('Weg', () => {
  it('ohne Eintrag: Ticket der Web-Instanz; mit Eintrag: eigener; entfernt: wieder Ticket', async () => {
    expect(await secretaryWegFuer(ORT)).toEqual({ art: 'ticket-web-instanz', ort: ORT })
    await secretaryHandEintragen('https://secretary.buero.example.org/api/', HAND)
    expect(await secretaryWegFuer(ORT)).toEqual({ art: 'eigener-secretary', adresse: 'https://secretary.buero.example.org/api', schluessel: HAND })
    await secretaryHandEntfernen()
    expect((await secretaryWegFuer(ORT)).art).toBe('ticket-web-instanz')
  })

  it('ohne Verbindung: Fehler statt eines Wegs', async () => {
    await bruecke.ablageLoeschen()
    await expect(secretaryWegFuer(ORT)).rejects.toThrow(/mit keiner Web-Instanz verbunden/)
  })
})

describe('Ticket ueber die Leitung', () => {
  it('fragt secretary.ticket mit Library, Auftrag, Route, Groesse', async () => {
    const t = await ticketUeberLeitung(ORT, { auftrag: 'job-1', pfad: '/api/pdf/process', dateiGroesse: 10 })
    expect(t).toEqual({ ticket: 'cGF5bG9hZA.c2ln', adresse: 'https://secretary.example.org', ablauf: 1_800_000_000 })
    expect(gesendet[0]).toEqual({ aufruf: 'secretary.ticket', argumente: { auftrag: 'job-1', pfad: '/api/pdf/process', dateiGroesse: 10, libraryId: 'fern-1' } })
    expect(protokoll.join('\n')).not.toContain(GERAET)
  })

  it('Ablehnung (403, 400) und falsche Form: Klartext der Web-Instanz', async () => {
    antwortDerWebInstanz = { status: 403, body: { fehler: 'kein-zugriff', meldung: 'Mitgestalten fehlt.' } }
    await expect(ticketUeberLeitung(ORT, { auftrag: 'job-1', pfad: '/api/pdf/process', dateiGroesse: 10 })).rejects.toThrow(/Mitgestalten fehlt/)
    antwortDerWebInstanz = { status: 400, body: { fehler: 'anfrage-ungueltig', meldung: 'kein Secretary eingerichtet' } }
    await expect(ticketUeberLeitung(ORT, { auftrag: 'job-1', pfad: '/api/pdf/process', dateiGroesse: 10 })).rejects.toThrow(/kein Secretary eingerichtet/)
    antwortDerWebInstanz = { status: 200, body: { ok: true, ticket: 'ohne-punkt', adresse: 'x', ablauf: 1 } }
    await expect(ticketUeberLeitung(ORT, { auftrag: 'job-1', pfad: '/api/pdf/process', dateiGroesse: 10 })).rejects.toThrow(/unbekannte Form/)
  })
})

describe('Eigener Secretary von Hand', () => {
  it('Route zeigt nie den Schluessel; unverschluesselte Adresse und Leerzeichen werden abgelehnt', async () => {
    const put = await handPUT(new Request('http://app.test/api/verbindung/secretary', {
      method: 'PUT', body: JSON.stringify({ adresse: 'https://secretary.buero.example.org', schluessel: HAND }),
    }))
    expect(put.status).toBe(200)
    for (const text of [await put.text(), await (await handGET()).text()]) {
      expect(text).toContain('secretary.buero.example.org')
      expect(text).not.toContain(HAND)
    }
    expect(protokoll.join('\n')).not.toContain(HAND)
    expect((await leseVerbindung(bruecke))?.secretary?.hand?.schluessel).toBe(HAND)
    await expect(secretaryHandEintragen('http://nas.buero.lan:5001', HAND)).rejects.toBeInstanceOf(SecretaryHandFehler)
    await expect(secretaryHandEintragen('https://secretary.example.org', 'mit leerzeichen')).rejects.toBeInstanceOf(SecretaryHandFehler)
  })

  it('ohne Verbindung laesst sich nichts eintragen; beschaedigter Eintrag ist ein Fehler', async () => {
    await bruecke.ablageSchreiben(JSON.stringify({ fassung: 1, adresse: WEB, kennung: 'k', geraetName: 'R', schluessel: GERAET, verbundenAm: 'x', secretary: { hand: { adresse: 'a' } } }))
    await expect(leseVerbindung(bruecke)).rejects.toThrow(/eigene Secretary ist beschädigt/)
    await bruecke.ablageLoeschen()
    await expect(secretaryHandEintragen('https://secretary.example.org', HAND)).rejects.toBeInstanceOf(SecretaryHandFehler)
  })
})
