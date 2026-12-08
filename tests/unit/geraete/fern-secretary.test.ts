/**
 * Fern-Aufruf `secretary.zugang` der Web-Instanz (E10, 08.12.2026):
 * Besitzerin und Co-Creator bekommen Adresse und Schluessel einer Library mit
 * eigenem Zugang, die Leserin nicht (403), eine fremde Library 403, ein
 * widerrufenes Geraet 401. Den Zugang der Web-Instanz selbst (Umgebung) gibt
 * sie nie mit. Der Schluessel steht in keinem Protokoll.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

const SCHLUESSEL = 'sk-library-geheim-0123456789'
const RUHEND = 'sk-ruhend-nicht-aktiv-987654'
const UMGEBUNG = 'sk-umgebung-der-web-instanz-42'
const PERSON = 'person@example.org'

const h = vi.hoisted(() => ({
  eigene: new Map<string, string[]>(),
  geteilte: new Map<string, Array<{ id: string; accessRole: string }>>(),
  rollen: new Map<string, string>(),
}))

vi.mock('@/lib/services/library-service', () => {
  const lib = (id: string) => ({
    id, label: id, type: 'local', path: '', isEnabled: true,
    config: {
      secretaryService: id === 'lib-ohne'
        ? { useCustomConfig: false, apiUrl: 'https://ruhend.example.org', apiKey: RUHEND }
        : { useCustomConfig: true, apiUrl: 'https://secretary.example.org', apiKey: SCHLUESSEL, template: 'vortrag' },
    },
  })
  const alle = (email: string) => [...(h.eigene.get(email) ?? []), ...(h.geteilte.get(email) ?? []).map((l) => l.id)]
  return {
    LibraryService: {
      getInstance: () => ({
        getLibrary: async (email: string, id: string) => (alle(email).includes(id) ? lib(id) : null),
        isOwner: async (email: string, id: string) => (h.eigene.get(email) ?? []).includes(id),
      }),
    },
  }
})
vi.mock('@/lib/repositories/library-members-repo', () => ({
  getActiveMemberRole: async (libraryId: string, email: string) => h.rollen.get(`${libraryId}|${email}`) ?? null,
}))

import { attrappe } from '../db/mongo-attrappe'
import { beantworteFernAufruf, FERN_AUFRUFE } from '@/lib/geraete/fern-route'
import { fernText } from '@/lib/geraete/fern-daten'
import { anfrageStellen, codeEinloesen, geraetWiderrufen } from '@/lib/geraete/geraete-schluessel-service'
import { challengeAus, neuesPruefwort } from '@/lib/geraete/geraete-format'
import { parseSecretaryZugang } from '@/lib/geraete/secretary-zugang-typen'

let protokoll: string[] = []

async function geraet(): Promise<{ schluessel: string; kennung: string }> {
  const pruefwort = neuesPruefwort()
  return codeEinloesen(await anfrageStellen(PERSON, 'Rechner', challengeAus(pruefwort)), pruefwort)
}

async function zugang(schluessel: string, libraryId: string): Promise<{ status: number; text: string; body: unknown }> {
  const res = await beantworteFernAufruf(new Request('http://web.test/api/geraete/fern', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${schluessel}` },
    body: fernText({ aufruf: 'secretary.zugang', argumente: { libraryId } }),
  }))
  const text = await res.text()
  return { status: res.status, text, body: JSON.parse(text) }
}

beforeEach(() => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.stubEnv('SECRETARY_SERVICE_URL', 'https://umgebung.example.org')
  vi.stubEnv('SECRETARY_SERVICE_API_KEY', UMGEBUNG)
  attrappe.leeren()
  h.eigene.clear(); h.geteilte.clear(); h.rollen.clear()
  h.eigene.set(PERSON, ['lib-eigen', 'lib-ohne'])
  h.geteilte.set(PERSON, [{ id: 'lib-ko', accessRole: 'co-creator' }, { id: 'lib-lesen', accessRole: 'reader' }])
  h.rollen.set(`lib-ko|${PERSON}`, 'co-creator')
  h.rollen.set(`lib-lesen|${PERSON}`, 'reader')
  h.eigene.set('andere@example.org', ['lib-fremd'])
  protokoll = []
  for (const art of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, art).mockImplementation((...args: unknown[]) => { protokoll.push(JSON.stringify(args)) })
  }
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('secretary.zugang', () => {
  it('steht in FERN_AUFRUFE mit Recht Mitgestalten', () => {
    expect(FERN_AUFRUFE.get('secretary.zugang')?.recht).toBe('library-mitgestalten')
  })

  it('Besitzerin und Co-Creator bekommen Adresse und Schluessel der Library', async () => {
    const { schluessel } = await geraet()
    for (const lib of ['lib-eigen', 'lib-ko']) {
      const { status, body } = await zugang(schluessel, lib)
      expect(status, lib).toBe(200)
      expect(parseSecretaryZugang(body)).toEqual({
        ok: true, zugang: { adresse: 'https://secretary.example.org', schluessel: SCHLUESSEL, art: 'library' },
      })
    }
  })

  it('Leserin bekommt keinen Schluessel (403)', async () => {
    const { schluessel } = await geraet()
    const { status, text, body } = await zugang(schluessel, 'lib-lesen')
    expect(status).toBe(403)
    expect(body).toMatchObject({ fehler: 'kein-zugriff' })
    expect(text).not.toContain(SCHLUESSEL)
  })

  it('fremde Library 403, widerrufenes Geraet 401', async () => {
    const { schluessel, kennung } = await geraet()
    expect((await zugang(schluessel, 'lib-fremd')).status).toBe(403)
    await geraetWiderrufen(PERSON, kennung)
    const widerrufen = await zugang(schluessel, 'lib-eigen')
    expect(widerrufen.status).toBe(401)
    expect(widerrufen.text).not.toContain(SCHLUESSEL)
  })

  it('ohne eigenen Zugang der Library: kein Schluessel, weder ruhender noch der der Web-Instanz', async () => {
    const { schluessel } = await geraet()
    const { status, text, body } = await zugang(schluessel, 'lib-ohne')
    expect(status).toBe(200)
    expect(parseSecretaryZugang(body)).toMatchObject({ ok: true, zugang: null, grund: 'library-ohne-eigenen-zugang' })
    expect(text).not.toContain(RUHEND)
    expect(text).not.toContain(UMGEBUNG)
    expect(text).not.toContain('umgebung.example.org')
  })

  it('protokolliert nur, DASS uebergeben wurde — nie den Schluessel', async () => {
    const { schluessel, kennung } = await geraet()
    await zugang(schluessel, 'lib-eigen')
    await zugang(schluessel, 'lib-lesen')
    await zugang(schluessel, 'lib-ohne')
    const alles = protokoll.join('\n')
    expect(alles).toContain('Secretary-Zugang übergeben')
    expect(alles).toContain(kennung)
    for (const geheim of [SCHLUESSEL, RUHEND, UMGEBUNG, schluessel]) expect(alles).not.toContain(geheim)
  })
})
