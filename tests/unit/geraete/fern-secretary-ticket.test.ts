/**
 * Welle T2: Die Web-Instanz stellt ueber `secretary.ticket` ein Ticket aus,
 * das der Secretary seit T1 prueft. Geprueft wird: Form und Unterschrift
 * (HMAC-SHA256 ueber den base64url-Payload), genau die Felder des Formats,
 * Mitgestalten als Recht, laute Ablehnung falscher Angaben, und dass weder
 * Schluessel noch Ticket ins Protokoll oder der Schluessel in die Antwort geht.
 */
import { createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

const h = vi.hoisted(() => ({
  eigene: new Map<string, string[]>(),
  geteilte: new Map<string, string[]>(),
  rollen: new Map<string, string>(),
  configs: new Map<string, Record<string, unknown>>(),
}))
vi.mock('@/lib/services/library-service', () => {
  const alle = (email: string) => [...(h.eigene.get(email) ?? []), ...(h.geteilte.get(email) ?? [])]
  return {
    LibraryService: {
      getInstance: () => ({
        getLibrary: async (email: string, id: string) =>
          (alle(email).includes(id) ? { id, label: id, type: 'local', path: '', isEnabled: true, config: h.configs.get(id) ?? {} } : null),
        isOwner: async (email: string, id: string) => (h.eigene.get(email) ?? []).includes(id),
      }),
    },
  }
})
vi.mock('@/lib/repositories/library-members-repo', () => ({
  getActiveMemberRole: async (libraryId: string, email: string) => h.rollen.get(`${libraryId}|${email}`) ?? null,
  isLibraryOwner: async (libraryId: string, email: string) => (h.eigene.get(email) ?? []).includes(libraryId),
}))

import { attrappe } from '../db/mongo-attrappe'
import { beantworteFernAufruf } from '@/lib/geraete/fern-route'
import { anfrageStellen, codeEinloesen } from '@/lib/geraete/geraete-schluessel-service'
import { challengeAus, neuesPruefwort } from '@/lib/geraete/geraete-format'
import { ticketLebensdauer, unterschreibeTicket } from '@/lib/geraete/secretary-ticket-ausstellen'

const PERSON = 'person@example.org'
const UMGEBUNG_SCHLUESSEL = 'sk-web-instanz-geheim-4711'
const LIB_SCHLUESSEL = 'sk-library-eigen-0815'
const GUELTIG = { auftrag: 'job-123', pfad: '/api/pdf/process', dateiGroesse: 1000 }
let protokoll: string[] = []

async function schluessel(): Promise<string> {
  const pruefwort = neuesPruefwort()
  return (await codeEinloesen(await anfrageStellen(PERSON, 'Rechner', challengeAus(pruefwort)), pruefwort)).schluessel
}

async function rufe(s: string, libraryId: string, argumente: Record<string, unknown> = GUELTIG) {
  const res = await beantworteFernAufruf(new Request('http://web.test/api/geraete/fern', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s}` },
    body: JSON.stringify({ aufruf: 'secretary.ticket', argumente: { ...argumente, libraryId } }),
  }))
  const text = await res.text()
  return { status: res.status, text, body: JSON.parse(text) as Record<string, unknown> }
}

function payloadAus(ticket: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(ticket.split('.')[0], 'base64url').toString('utf8')) as Record<string, unknown>
}

beforeEach(() => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.stubEnv('SECRETARY_SERVICE_URL', 'https://secretary.example.org/')
  vi.stubEnv('SECRETARY_SERVICE_API_KEY', UMGEBUNG_SCHLUESSEL)
  vi.stubEnv('SECRETARY_TICKET_TTL_SECONDS', '')
  attrappe.leeren()
  h.eigene.clear(); h.geteilte.clear(); h.rollen.clear(); h.configs.clear()
  h.eigene.set(PERSON, ['lib-eigen'])
  h.geteilte.set(PERSON, ['lib-ko', 'lib-lesen'])
  h.rollen.set(`lib-ko|${PERSON}`, 'co-creator')
  h.eigene.set('andere@example.org', ['lib-fremd'])
  h.configs.set('lib-ko', { secretaryService: { useCustomConfig: true, apiUrl: 'https://eigen.example.org/api', apiKey: LIB_SCHLUESSEL } })
  protokoll = []
  for (const art of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, art).mockImplementation((...args: unknown[]) => { protokoll.push(JSON.stringify(args)) })
  }
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('Format', () => {
  it('base64url ohne Auffuellzeichen, HMAC-SHA256 ueber den Payload', () => {
    const felder = { v: 1 as const, lib: 'l', auftrag: 'a', pfad: '/api/audio/process' as const, max_bytes: 5, exp: 9, nonce: 'n'.repeat(24), kein_cache: true, loeschen_nach_abholen: true }
    const [payload, signatur] = unterschreibeTicket('k', felder).split('.')
    expect(payload).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(signatur).toBe(createHmac('sha256', 'k').update(payload, 'ascii').digest('base64url'))
    expect(signatur).not.toContain('=')
  })

  it('Lebensdauer: Vorgabe 300, hoechstens 900, ungueltig ist ein Fehler', () => {
    expect(ticketLebensdauer(undefined)).toBe(300)
    expect(ticketLebensdauer('900')).toBe(900)
    for (const falsch of ['901', '10', 'abc', '-5', '3.5', '1e3']) expect(() => ticketLebensdauer(falsch), falsch).toThrow(/SECRETARY_TICKET_TTL_SECONDS/)
  })
})

describe('secretary.ticket', () => {
  it('Besitzerin: Ticket mit genau den Feldern, Schluessel der Umgebung, nie in Antwort oder Protokoll', async () => {
    const jetzt = Math.floor(Date.now() / 1000)
    const r = await rufe(await schluessel(), 'lib-eigen')
    expect(r.status).toBe(200)
    expect(Object.keys(r.body).sort()).toEqual(['ablauf', 'adresse', 'ok', 'ticket'])
    expect(r.body.adresse).toBe('https://secretary.example.org')
    const ticket = String(r.body.ticket)
    const p = payloadAus(ticket)
    expect(Object.keys(p).sort()).toEqual(['auftrag', 'exp', 'kein_cache', 'lib', 'loeschen_nach_abholen', 'max_bytes', 'nonce', 'pfad', 'v'])
    expect(p).toMatchObject({ v: 1, lib: 'lib-eigen', auftrag: 'job-123', pfad: '/api/pdf/process', max_bytes: 1000 + 64 * 1024, kein_cache: true, loeschen_nach_abholen: true })
    expect(String(p.nonce)).toMatch(/^[A-Za-z0-9_-]{16,128}$/)
    expect(Number(p.exp) - jetzt).toBeGreaterThanOrEqual(299)
    expect(Number(p.exp) - jetzt).toBeLessThanOrEqual(301)
    expect(r.body.ablauf).toBe(p.exp)
    expect(ticket.split('.')[1]).toBe(createHmac('sha256', UMGEBUNG_SCHLUESSEL).update(ticket.split('.')[0], 'ascii').digest('base64url'))
    expect(r.text).not.toContain(UMGEBUNG_SCHLUESSEL)
    const log = protokoll.join('\n')
    expect(log).toContain('Secretary-Ticket ausgestellt')
    expect(log).not.toContain(UMGEBUNG_SCHLUESSEL)
    expect(log).not.toContain(ticket.split('.')[1])
  })

  it('Co-Creator: eigener Secretary der Library; zwei Tickets haben verschiedene Einmal-Nummern', async () => {
    const s = await schluessel()
    const a = await rufe(s, 'lib-ko')
    const b = await rufe(s, 'lib-ko')
    expect(a.body.adresse).toBe('https://eigen.example.org/api')
    const [payload, signatur] = String(a.body.ticket).split('.')
    expect(signatur).toBe(createHmac('sha256', LIB_SCHLUESSEL).update(payload, 'ascii').digest('base64url'))
    expect(payloadAus(String(a.body.ticket)).nonce).not.toBe(payloadAus(String(b.body.ticket)).nonce)
  })

  it('Text-Routen (Secretary T1b, T1c; H4b-3, H4b-4): Ticket fuer genau diese Route; Leserin 403', async () => {
    const s = await schluessel()
    for (const pfad of ['/api/transformer/template', '/api/transformer/chat', '/api/transformer/text', '/api/rag/embed-text']) {
      const r = await rufe(s, 'lib-ko', { ...GUELTIG, pfad })
      expect(r.status).toBe(200)
      expect(payloadAus(String(r.body.ticket))).toMatchObject({ lib: 'lib-ko', pfad, kein_cache: true, loeschen_nach_abholen: true })
    }
    expect(await rufe(s, 'lib-lesen', { ...GUELTIG, pfad: '/api/transformer/template' })).toMatchObject({ status: 403 })
    expect(await rufe(s, 'lib-lesen', { ...GUELTIG, pfad: '/api/rag/embed-text' })).toMatchObject({ status: 403 })
  })

  it('Leserin und fremde Library: 403', async () => {
    const s = await schluessel()
    expect(await rufe(s, 'lib-lesen')).toMatchObject({ status: 403, body: { fehler: 'kein-zugriff' } })
    expect(await rufe(s, 'lib-fremd')).toMatchObject({ status: 403, body: { fehler: 'kein-zugriff' } })
  })

  it.each([
    [{ ...GUELTIG, pfad: '/api/rag/embed-query' }, /kein Ticket/],
    [{ ...GUELTIG, pfad: '/api/text2image/generate' }, /kein Ticket/],
    [{ ...GUELTIG, pfad: '/api/transformer/xxl-text' }, /kein Ticket/],
    [{ ...GUELTIG, pfad: '/api/pdf/process?x=1' }, /kein Ticket/],
    [{ ...GUELTIG, dateiGroesse: 0 }, /dateiGroesse/],
    [{ ...GUELTIG, dateiGroesse: 2 * 1024 * 1024 * 1024 + 1 }, /dateiGroesse/],
    [{ ...GUELTIG, dateiGroesse: 1.5 }, /dateiGroesse/],
    [{ ...GUELTIG, auftrag: 'job 1' }, /auftrag/],
    [{ ...GUELTIG, auftrag: 'a'.repeat(201) }, /auftrag/],
    [{ ...GUELTIG, max_bytes: 5 }, /Unbekannte Argumente/],
  ])('falsche Angaben %o: 400 mit Klartext', async (argumente, meldung) => {
    const r = await rufe(await schluessel(), 'lib-eigen', argumente)
    expect(r.status).toBe(400)
    expect(r.body).toMatchObject({ fehler: 'anfrage-ungueltig' })
    expect(String(r.body.meldung)).toMatch(meldung)
  })

  it('ohne Secretary an der Web-Instanz: 400 mit Klartext; ungueltige Lebensdauer: Fehler', async () => {
    const s = await schluessel()
    vi.stubEnv('SECRETARY_SERVICE_API_KEY', '')
    const ohne = await rufe(s, 'lib-eigen')
    expect(ohne.status).toBe(400)
    expect(String(ohne.body.meldung)).toMatch(/kein Secretary eingerichtet/)
    vi.stubEnv('SECRETARY_SERVICE_API_KEY', UMGEBUNG_SCHLUESSEL)
    vi.stubEnv('SECRETARY_TICKET_TTL_SECONDS', '3600')
    expect((await rufe(s, 'lib-eigen')).status).toBe(500)
    expect(protokoll.join('\n')).toContain('SECRETARY_TICKET_TTL_SECONDS')
  })
})
