/**
 * Fern-Route der Web-Instanz (Welle O4): abgelehnte Aufrufe ohne, mit falschem
 * und mit widerrufenem Schluessel; Rechte je Aufruf (Mitgliedschaft weg →
 * Library weg); Geraete-Schluessel und MCP-Schluessel bleiben getrennt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

const bibliotheken = vi.hoisted(() => ({
  eigene: new Map<string, Array<{ id: string; label: string }>>(),
  geteilte: new Map<string, Array<{ id: string; label: string; accessRole: 'co-creator' | 'reader' }>>(),
}))
vi.mock('@/lib/services/library-service', () => ({
  LibraryService: {
    getInstance: () => ({
      getUserLibraries: async (email: string) => bibliotheken.eigene.get(email) ?? [],
      getSharedLibrariesForUser: async (email: string) => bibliotheken.geteilte.get(email) ?? [],
    }),
  },
}))

import { attrappe } from '../db/mongo-attrappe'
import { beantworteFernAufruf } from '@/lib/geraete/fern-route'
import { anfrageStellen, codeEinloesen, geraetWiderrufen } from '@/lib/geraete/geraete-schluessel-service'
import { challengeAus, neuesPruefwort } from '@/lib/geraete/geraete-format'
import { buildMcpAccountKey, verifyMcpAccountKey } from '@/lib/mcp/account-key'
import { resolveMcpAccountKey } from '@/lib/mcp/account-key-service'
import { checkMcpAuth } from '@/lib/mcp/auth'

const PERSON = 'person@example.org'

async function verbundenesGeraet(): Promise<{ schluessel: string; kennung: string }> {
  const pruefwort = neuesPruefwort()
  const code = await anfrageStellen(PERSON, 'Rechner im Buero', challengeAus(pruefwort))
  return codeEinloesen(code, pruefwort)
}

function aufruf(aufrufName: unknown, schluessel?: string): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (schluessel !== undefined) headers.Authorization = `Bearer ${schluessel}`
  return new Request('http://web.test/api/geraete/fern', { method: 'POST', headers, body: JSON.stringify({ aufruf: aufrufName }) })
}

async function antwort(request: Request): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await beantworteFernAufruf(request)
  return { status: res.status, body: (await res.json()) as Record<string, unknown> }
}

beforeEach(() => {
  attrappe.leeren()
  bibliotheken.eigene.clear()
  bibliotheken.geteilte.clear()
  bibliotheken.eigene.set(PERSON, [{ id: 'lib-eigen', label: 'Eigene' }])
  bibliotheken.geteilte.set(PERSON, [{ id: 'lib-team', label: 'Team', accessRole: 'co-creator' }])
})

describe('Fern-Route: Zugang', () => {
  it('ohne Schluessel 401', async () => {
    expect(await antwort(aufruf('libraries.meine'))).toMatchObject({ status: 401, body: { fehler: 'schluessel-fehlt' } })
  })

  it('mit falschem oder fremd geformtem Schluessel 401', async () => {
    await verbundenesGeraet()
    for (const falsch of [`ksg_${'0'.repeat(64)}`, 'irgendwas', 'ksg_kurz']) {
      expect(await antwort(aufruf('libraries.meine', falsch))).toMatchObject({ status: 401, body: { fehler: 'schluessel-ungueltig' } })
    }
  })

  it('mit widerrufenem Schluessel 401, auch mitten im Betrieb', async () => {
    const { schluessel, kennung } = await verbundenesGeraet()
    expect((await antwort(aufruf('libraries.meine', schluessel))).status).toBe(200)
    expect(await geraetWiderrufen(PERSON, kennung)).toBe(true)
    expect(await antwort(aufruf('libraries.meine', schluessel))).toMatchObject({ status: 401, body: { fehler: 'schluessel-ungueltig' } })
  })

  it('unbekannter Aufruf 400, auch mit gueltigem Schluessel', async () => {
    const { schluessel } = await verbundenesGeraet()
    for (const name of ['libraries.alle', '__proto__', 42, null]) {
      expect(await antwort(aufruf(name, schluessel))).toMatchObject({ status: 400, body: { fehler: 'aufruf-unbekannt' } })
    }
  })

  it('ein MCP-Kontoschluessel ist an der Fern-Route ungueltig', async () => {
    const mcp = await buildMcpAccountKey({ userEmail: PERSON, nonceHex: 'ab'.repeat(16), secret: 'geheim' })
    expect((await antwort(aufruf('libraries.meine', mcp))).status).toBe(401)
  })
})

describe('Fern-Route: Rechte je Aufruf', () => {
  it('liefert eigene und geteilte Libraries mit Rolle, sonst nichts', async () => {
    const { schluessel } = await verbundenesGeraet()
    const { status, body } = await antwort(aufruf('libraries.meine', schluessel))
    expect(status).toBe(200)
    expect(body).toEqual({
      libraries: [
        { id: 'lib-eigen', label: 'Eigene', rolle: 'owner' },
        { id: 'lib-team', label: 'Team', rolle: 'co-creator' },
      ],
    })
  })

  it('verliert die Person ihre Mitgliedschaft, fehlt die Library beim naechsten Aufruf', async () => {
    const { schluessel } = await verbundenesGeraet()
    expect(((await antwort(aufruf('libraries.meine', schluessel))).body.libraries as unknown[]).length).toBe(2)
    bibliotheken.geteilte.set(PERSON, [])
    expect((await antwort(aufruf('libraries.meine', schluessel))).body).toEqual({
      libraries: [{ id: 'lib-eigen', label: 'Eigene', rolle: 'owner' }],
    })
  })

  it('geraet.trennen widerruft genau dieses Geraet', async () => {
    const eins = await verbundenesGeraet()
    const zwei = await verbundenesGeraet()
    expect((await antwort(aufruf('geraet.trennen', eins.schluessel))).body).toEqual({ getrennt: true })
    expect((await antwort(aufruf('libraries.meine', eins.schluessel))).status).toBe(401)
    expect((await antwort(aufruf('libraries.meine', zwei.schluessel))).status).toBe(200)
  })
})

describe('Geraete-Schluessel erreicht die MCP-Werkzeuge nicht', () => {
  it('weder Middleware-Signatur noch Route noch Legacy-Pruefung nehmen ihn an', async () => {
    vi.stubEnv('MCP_API_KEY', 'geheim')
    const { schluessel } = await verbundenesGeraet()
    expect(await verifyMcpAccountKey(schluessel, 'geheim')).toBeNull()
    expect(await resolveMcpAccountKey(schluessel)).toBeNull()
    expect(checkMcpAuth({ authorizationHeader: `Bearer ${schluessel}`, configuredKey: 'geheim', configuredUserEmail: PERSON }))
      .toEqual({ ok: false, reason: 'invalid_token' })
    vi.unstubAllEnvs()
  })
})
