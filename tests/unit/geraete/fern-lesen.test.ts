/**
 * Lesende Fern-Aufrufe der Web-Instanz (Welle H2): Jeder Aufruf mit Recht
 * `library-lesen` antwortet fuer eine Library der Person, lehnt eine fremde
 * Library ab (403) und einen widerrufenen Schluessel (401). Dazu der Waechter:
 * Kein Eintrag in `FERN_AUFRUFE` ohne Recht, keine Sammel-Ausnahme.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

interface TestLibrary { id: string; label: string; type: 'local'; path: string; isEnabled: boolean; config: Record<string, unknown> }
const bibliotheken = vi.hoisted(() => ({
  eigene: new Map<string, TestLibrary[]>(),
  geteilte: new Map<string, Array<TestLibrary & { accessRole: 'co-creator' | 'reader' }>>(),
}))
vi.mock('@/lib/services/library-service', () => {
  const alle = (email: string) => [...(bibliotheken.eigene.get(email) ?? []), ...(bibliotheken.geteilte.get(email) ?? [])]
  return {
    LibraryService: {
      getInstance: () => ({
        getUserLibraries: async (email: string) => bibliotheken.eigene.get(email) ?? [],
        getSharedLibrariesForUser: async (email: string) => bibliotheken.geteilte.get(email) ?? [],
        getLibrary: async (email: string, id: string) => alle(email).find((l) => l.id === id) ?? null,
        isOwner: async (email: string, id: string) => (bibliotheken.eigene.get(email) ?? []).some((l) => l.id === id),
        toClientLibraries: (libs: TestLibrary[]) => libs.map((l) => ({ id: l.id, label: l.label, type: l.type, path: '', isEnabled: true, config: {} })),
      }),
    },
  }
})

import { attrappe } from '../db/mongo-attrappe'
import { beantworteFernAufruf, FERN_AUFRUFE } from '@/lib/geraete/fern-route'
import { FERN_RECHTE, LIBRARY_RECHTE } from '@/lib/geraete/fern-eintrag'
import { anfrageStellen, codeEinloesen, geraetWiderrufen } from '@/lib/geraete/geraete-schluessel-service'
import { challengeAus, neuesPruefwort } from '@/lib/geraete/geraete-format'
import { createChat } from '@/lib/db/chats-repo'

const PERSON = 'person@example.org'
const ANDERE = 'andere@example.org'
const O4_AUFRUFE = new Set(['libraries.meine', 'geraet.trennen'])
const LESENDE = [...FERN_AUFRUFE.entries()].filter(([, e]) => e.recht === 'library-lesen').map(([name]) => name)

function lib(id: string, label: string): TestLibrary {
  return { id, label, type: 'local', path: '', isEnabled: true, config: {} }
}

async function verbundenesGeraet(): Promise<{ schluessel: string; kennung: string }> {
  const pruefwort = neuesPruefwort()
  return codeEinloesen(await anfrageStellen(PERSON, 'Rechner', challengeAus(pruefwort)), pruefwort)
}

async function rufe(schluessel: string, aufruf: string, argumente: Record<string, unknown>): Promise<{ status: number; body: unknown }> {
  const request = new Request('http://web.test/api/geraete/fern', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${schluessel}` },
    body: JSON.stringify({ aufruf, argumente }),
  })
  const res = await beantworteFernAufruf(request)
  return { status: res.status, body: await res.json() }
}

beforeEach(() => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  attrappe.leeren()
  bibliotheken.eigene.clear()
  bibliotheken.geteilte.clear()
  bibliotheken.eigene.set(PERSON, [lib('lib-eigen', 'Eigene')])
  bibliotheken.geteilte.set(PERSON, [{ ...lib('lib-team', 'Team'), accessRole: 'reader' }])
  bibliotheken.eigene.set(ANDERE, [lib('lib-fremd', 'Fremd')])
})

describe('Waechter: jeder Fern-Aufruf hat ein Recht', () => {
  it('jeder Eintrag nennt ein bekanntes Recht und kann ausgefuehrt werden', () => {
    for (const [name, eintrag] of FERN_AUFRUFE) {
      expect(FERN_RECHTE, name).toContain(eintrag.recht)
      expect(typeof eintrag.ausfuehren, name).toBe('function')
    }
  })

  it('ausser den zwei O4-Aufrufen prueft jeder die Library der Person', () => {
    for (const [name, eintrag] of FERN_AUFRUFE) {
      if (!O4_AUFRUFE.has(name)) expect(LIBRARY_RECHTE.has(eintrag.recht), `${name}: ${eintrag.recht}`).toBe(true)
    }
    expect(LESENDE.length).toBeGreaterThanOrEqual(25)
  })
})

describe('Rechte je lesendem Aufruf', () => {
  it.each(LESENDE)('%s: fremde Library 403, ohne Library 400', async (aufruf) => {
    const { schluessel } = await verbundenesGeraet()
    expect(await rufe(schluessel, aufruf, { libraryId: 'lib-fremd' })).toMatchObject({ status: 403, body: { fehler: 'kein-zugriff' } })
    expect((await rufe(schluessel, aufruf, {})).status).toBe(400)
  })

  it.each(LESENDE)('%s: widerrufener Schluessel 401', async (aufruf) => {
    const { schluessel, kennung } = await verbundenesGeraet()
    await geraetWiderrufen(PERSON, kennung)
    expect(await rufe(schluessel, aufruf, { libraryId: 'lib-eigen' })).toMatchObject({ status: 401, body: { fehler: 'schluessel-ungueltig' } })
  })

  it('verliert die Person die Mitgliedschaft, ist die Library beim naechsten Aufruf zu', async () => {
    const { schluessel } = await verbundenesGeraet()
    expect((await rufe(schluessel, 'library.lesen', { libraryId: 'lib-team' })).status).toBe(200)
    bibliotheken.geteilte.set(PERSON, [])
    expect((await rufe(schluessel, 'library.lesen', { libraryId: 'lib-team' })).status).toBe(403)
  })
})

describe('Erlaubte Aufrufe', () => {
  it('library.lesen liefert die Client-Sicht und die Rolle', async () => {
    const { schluessel } = await verbundenesGeraet()
    expect(await rufe(schluessel, 'library.lesen', { libraryId: 'lib-team' })).toMatchObject({
      status: 200, body: { library: { id: 'lib-team', label: 'Team' }, rolle: 'reader' },
    })
  })

  it('chats.liste liefert nur Chats der Person in dieser Library, Person verborgen, Datum als Marke', async () => {
    const { schluessel } = await verbundenesGeraet()
    await createChat('lib-eigen', PERSON, 'Meine Frage')
    await createChat('lib-eigen', ANDERE, 'Fremde Frage')
    await createChat('lib-team', PERSON, 'Andere Library')
    const { status, body } = await rufe(schluessel, 'chats.liste', { libraryId: 'lib-eigen', limit: 10 })
    expect(status).toBe(200)
    expect(body).toEqual([expect.objectContaining({ title: 'Meine Frage', userEmail: '@person', createdAt: { '@datum': expect.any(String) } })])
    expect(JSON.stringify(body)).not.toContain(PERSON)
  })

  it('chats.lesen gibt einen Chat einer anderen Library nicht heraus', async () => {
    const { schluessel } = await verbundenesGeraet()
    const chatId = await createChat('lib-team', PERSON, 'Team-Chat')
    expect(await rufe(schluessel, 'chats.lesen', { libraryId: 'lib-eigen', chatId })).toEqual({ status: 200, body: null })
    expect((await rufe(schluessel, 'chats.lesen', { libraryId: 'lib-team', chatId })).body).toMatchObject({ chatId, title: 'Team-Chat' })
  })

  it('Sterne und Vorlagen antworten fuer die eigene Library', async () => {
    const { schluessel } = await verbundenesGeraet()
    expect(await rufe(schluessel, 'sterne.eigene', { libraryId: 'lib-eigen' })).toEqual({ status: 200, body: [] })
    expect(await rufe(schluessel, 'vorlagen.liste', { libraryId: 'lib-eigen' })).toEqual({ status: 200, body: [] })
  })

  it('unsaubere Argumente: 400 statt Abfrage', async () => {
    const { schluessel } = await verbundenesGeraet()
    for (const argumente of [
      { libraryId: 'lib-eigen', limit: 'viele' },
      { libraryId: 'lib-eigen', limit: 10, $where: '1' },
      { libraryId: 'lib-eigen', limit: 10, nested: { $gt: '' } },
    ]) {
      expect(await rufe(schluessel, 'chats.liste', argumente), JSON.stringify(argumente)).toMatchObject({ status: 400, body: { fehler: 'anfrage-ungueltig' } })
    }
  })
})
