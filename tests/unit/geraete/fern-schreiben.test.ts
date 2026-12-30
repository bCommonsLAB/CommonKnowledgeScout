/**
 * Schreibende Fern-Aufrufe der Web-Instanz (Wellen H3, H4b-4). Je Aufruf:
 * erlaubte Stufe schreibt (mit Library und Person der Web-Instanz), zu
 * niedrige Stufe 403, fremde Library 403, widerrufenes Geraet 401. Dazu der
 * Waechter: Jeder schreibende Aufruf hat hier ein Beispiel; kommt einer dazu,
 * schlaegt der Test an, bis er geprueft ist.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

interface TestLibrary { id: string; label: string; type: 'local'; path: string; isEnabled: boolean; config: Record<string, unknown> }
const h = vi.hoisted(() => {
  const aufrufe: Array<{ was: string; args: unknown[] }> = []
  return {
    eigene: new Map<string, Array<{ id: string }>>(),
    geteilte: new Map<string, Array<{ id: string; accessRole: string }>>(),
    rollen: new Map<string, string>(),
    aufrufe,
    merke: (was: string) => async (...args: unknown[]) => { aufrufe.push({ was, args }); return true },
  }
})

vi.mock('@/lib/services/library-service', () => {
  const lib = (id: string): TestLibrary => ({ id, label: id, type: 'local', path: '', isEnabled: true, config: { chat: { vectorStore: { collectionName: `vec_${id}` }, embeddings: { embeddingModel: 'voyage-3-large', dimensions: 8 } } } })
  const alle = (email: string) => [...(h.eigene.get(email) ?? []), ...(h.geteilte.get(email) ?? [])]
  return {
    LibraryService: {
      getInstance: () => ({
        getUserLibraries: async (email: string) => (h.eigene.get(email) ?? []).map((l) => lib(l.id)),
        getSharedLibrariesForUser: async (email: string) => (h.geteilte.get(email) ?? []).map((l) => ({ ...lib(l.id), accessRole: l.accessRole })),
        getLibrary: async (email: string, id: string) => (alle(email).some((l) => l.id === id) ? lib(id) : null),
        isOwner: async (email: string, id: string) => (h.eigene.get(email) ?? []).some((l) => l.id === id),
      }),
    },
  }
})
vi.mock('@/lib/repositories/library-members-repo', () => ({
  getActiveMemberRole: async (libraryId: string, email: string) => h.rollen.get(`${libraryId}|${email}`) ?? null,
  isLibraryOwner: async (libraryId: string, email: string) => (h.eigene.get(email) ?? []).some((l) => l.id === libraryId),
}))
vi.mock('@/lib/repositories/source-user-states-repo', async (orig) => ({
  ...(await orig<object>()),
  sterneSpeicher: async () => ({ zustandSetzen: h.merke('sterne.zustandSetzen'), zustandLoeschen: h.merke('sterne.zustandLoeschen') }),
}))
const PERSON = 'person@example.org'
const eigenerChat = (id: string) => ({ chatId: 'c1', libraryId: id, userEmail: PERSON, title: 'T', createdAt: new Date(), updatedAt: new Date() })
vi.mock('@/lib/db/chats-repo', async (orig) => ({
  ...(await orig<object>()),
  chatsSpeicher: async (id: string) => ({
    anlegen: h.merke('chats.anlegen'), aendern: h.merke('chats.aendern'), loeschen: h.merke('chats.loeschen'),
    lesen: async () => eigenerChat(id),
  }),
}))
vi.mock('@/lib/db/queries-repo', async (orig) => ({
  ...(await orig<object>()),
  fragenSpeicher: async (fuer: { libraryId: string }) => ({
    anlegen: h.merke('fragen.anlegen'), schrittAnhaengen: h.merke('fragen.schritt'), teilweiseAendern: h.merke('fragen.aendern'),
    loeschen: h.merke('fragen.loeschen'), cacheTreffer: async () => null,
    lesen: async () => ({ queryId: 'q1', libraryId: fuer.libraryId, userEmail: PERSON }),
  }),
}))
vi.mock('@/lib/repositories/shadow-twin-repo', async (orig) => ({
  ...(await orig<object>()),
  shadowTwinSpeicher: async () => new Proxy({}, { get: (_z, name) => (name === 'then' ? undefined : h.merke(`twins.${String(name)}`)) }),
}))
vi.mock('@/lib/repositories/vector-repo', async (orig) => ({
  ...(await orig<object>()),
  upsertVectors: h.merke('index.upsertVectors'), upsertVectorMeta: h.merke('index.upsertVectorMeta'), deleteVectorsByFileId: h.merke('index.delete'),
  getMetaByFileId: async (...args: unknown[]) => { h.aufrufe.push({ was: 'index.getMeta', args }); return { fileId: 'd', docMetaJson: { freigabe: 'intern' } } },
}))
vi.mock('@/lib/repositories/chunk-publication-status', async (orig) => ({
  ...(await orig<object>()),
  setChunkPublicationStatus: async (...args: unknown[]) => { h.aufrufe.push({ was: 'index.status', args }); return 3 },
}))
vi.mock('@/lib/repositories/auftraege-der-library', async (orig) => ({
  ...(await orig<object>()),
  auftraegeDerLibrary: async () => ({ abbrechen: h.merke('auftraege.abbrechen'), neuEinreihen: h.merke('auftraege.neuEinreihen') }),
}))
vi.mock('@/lib/geraete/secretary-ticket-ausstellen', () => ({ ticketFuerLibrary: (...args: unknown[]) => { h.aufrufe.push({ was: 'secretary.ticket', args }); return { ok: true, ticket: 'p.s', adresse: 'https://s.example.org', ablauf: 1 } } }))
vi.mock('@/lib/media/create-media-store', () => ({ resolveMediaConfig: () => ({ mode: 'azure', containerName: 'c' }) }))
vi.mock('@/lib/services/azure-storage-service', () => ({
  calculateImageHash: () => 'h16',
  AzureStorageService: class {
    async getImageUrlByHashWithScope() { return null }
    async uploadImageToScope(...args: unknown[]) { h.aufrufe.push({ was: 'medien.bildHochladen', args }); return 'https://blob.example.org/x.png' }
  },
}))
vi.mock('@/lib/repositories/erschliessung-verbrauch-repo', async (orig) => ({
  ...(await orig<object>()), speichereVerbrauchAufruf: async (...args: unknown[]) => { h.aufrufe.push({ was: 'verbrauch', args }); return 'gespeichert' },
}))
vi.mock('@/lib/repositories/template-repo', async (orig) => ({
  ...(await orig<object>()),
  templateSpeicher: async () => ({
    legeAn: h.merke('vorlagen.legeAn'), loesche: h.merke('vorlagen.loesche'),
    aendere: async (...args: unknown[]) => { h.aufrufe.push({ was: 'vorlagen.aendere', args }); return null },
  }),
}))

import { attrappe } from '../db/mongo-attrappe'
import { beantworteFernAufruf, FERN_AUFRUFE } from '@/lib/geraete/fern-route'
import { SCHREIB_RECHTE } from '@/lib/geraete/fern-eintrag'
import { fernText } from '@/lib/geraete/fern-daten'
import { anfrageStellen, codeEinloesen, geraetWiderrufen } from '@/lib/geraete/geraete-schluessel-service'
import { challengeAus, neuesPruefwort } from '@/lib/geraete/geraete-format'

const JETZT = '2026-12-07T10:00:00.000Z'
const KEY = { sourceId: 's1', kind: 'transformation', targetLanguage: 'de', templateName: 'vortrag' }
const AUFRUF = { prozessId: 'p1', zeit: JETZT, angabe: false, kostenStatus: null, kostenUsd: null, tokens: null, ausSpeicher: null, zeilen: [] }

/** Je schreibendem Aufruf gueltige Argumente (ohne libraryId). */
const BEISPIELE: Record<string, Record<string, unknown>> = {
  'sterne.setzen': { fileId: 'f1', state: 'favorite' },
  'sterne.loeschen': { fileId: 'f1' },
  'chats.anlegen': { chat: { chatId: 'c1', title: 'Frage', createdAt: new Date(JETZT), updatedAt: new Date(JETZT) } },
  'chats.aendern': { chatId: 'c1', title: 'Neu', updatedAt: new Date(JETZT) },
  'chats.loeschen': { chatId: 'c1' },
  'fragen.anlegen': { log: { queryId: 'q1', question: 'Was?', mode: 'concise', status: 'pending', createdAt: new Date(JETZT) } },
  'fragen.schrittAnhaengen': { queryId: 'q1', schritt: { indexName: 'i', stage: 'embed', level: 'question' } },
  'fragen.teilweiseAendern': { queryId: 'q1', felder: { status: 'ok', answer: 'So.' } },
  'fragen.loeschen': { queryId: 'q1' },
  'fragen.cacheTreffer': { cacheHash: 'h1' },
  'twins.schreibeArtefakt': { sourceId: 's1', kopf: { sourceName: 'a.pdf', parentId: 'root' }, key: KEY, record: { markdown: '# A', createdAt: JETZT, updatedAt: JETZT }, jetzt: JETZT },
  'twins.aendereArtefaktText': { sourceId: 's1', key: KEY, markdown: '# B', jetzt: JETZT },
  'twins.entferneArtefakt': { sourceId: 's1', key: KEY, jetzt: JETZT },
  'twins.entferneArtefakte': { sourceId: 's1', keys: [KEY], jetzt: JETZT },
  'twins.loesche': { sourceId: 's1' },
  'twins.setzeQuellkennung': { sourceId: 's1', quellkennung: { sourceContentHash: 'a'.repeat(64), sourceSize: 3, sourceHashedAt: JETZT }, jetzt: JETZT },
  'twins.ersetzeFragment': { sourceId: 's1', fragment: { name: 'img-0.jpeg', hash: 'x' }, jetzt: JETZT },
  'index.upsertVectors': { dimension: 8, modell: 'voyage-3-large', vectors: [{ _id: 'd-0', kind: 'chunk', fileId: 'd', embedding: [0, 1, 0, 0, 0, 0, 0, 0], upsertedAt: JETZT, publicationStatus: 'published' }] },
  'index.upsertVectorMeta': { dimension: 8, modell: 'voyage-3-large', metaDoc: { fileId: 'd', title: 'D', upsertedAt: JETZT, docMetaJson: { title: 'D' } } },
  'index.statusSpiegeln': { fileId: 'd' },
  'index.deleteVectorsByFileId': { fileId: 'd' },
  'verbrauch.haengeAufrufAn': { jobId: 'j1', schritt: 'extraktion', sourceItemId: 'q', aufruf: AUFRUF },
  'auftraege.abbrechen': { jobId: 'j1' },
  'auftraege.neuEinreihen': { jobId: 'j1' },
  'secretary.ticket': { auftrag: 'job-1', pfad: '/api/audio/process', dateiGroesse: 10 },
  'medien.bildHochladen': { quelle: 's1', bereich: 'books', inhaltsTyp: 'image/png', daten: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]).toString('base64') },
  'vorlagen.legeAn': { vorlage: { name: 'vortrag', metadata: { fields: [] }, systemprompt: 'S', markdownBody: '# T' } },
  'vorlagen.aendere': { id: 'x:vortrag', aenderung: { systemprompt: 'Neu' }, leeren: ['creation'], updatedAt: new Date(JETZT) },
  'vorlagen.loesche': { id: 'x:vortrag' },
}

const SCHREIBENDE = [...FERN_AUFRUFE.entries()].filter(([, e]) => SCHREIB_RECHTE.has(e.recht)).map(([n, e]) => [n, e.recht] as const)
const MITGESTALTEN = SCHREIBENDE.filter(([, r]) => r === 'library-mitgestalten').map(([n]) => n)
const EIGENES = SCHREIBENDE.filter(([, r]) => r === 'library-eigenes').map(([n]) => n)

async function geraet(): Promise<{ schluessel: string; kennung: string }> {
  const pruefwort = neuesPruefwort()
  return codeEinloesen(await anfrageStellen(PERSON, 'Rechner', challengeAus(pruefwort)), pruefwort)
}

async function rufe(schluessel: string, aufruf: string, libraryId: string): Promise<{ status: number; body: unknown }> {
  const res = await beantworteFernAufruf(new Request('http://web.test/api/geraete/fern', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${schluessel}` },
    body: fernText({ aufruf, argumente: { ...BEISPIELE[aufruf], libraryId } }),
  }))
  return { status: res.status, body: await res.json() }
}

beforeEach(() => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  attrappe.leeren()
  h.aufrufe.length = 0
  h.eigene.clear(); h.geteilte.clear(); h.rollen.clear()
  h.eigene.set(PERSON, [{ id: 'lib-eigen' }])
  h.geteilte.set(PERSON, [{ id: 'lib-ko', accessRole: 'co-creator' }, { id: 'lib-lesen', accessRole: 'reader' }])
  h.rollen.set(`lib-ko|${PERSON}`, 'co-creator')
  h.eigene.set('andere@example.org', [{ id: 'lib-fremd' }])
})

describe('Waechter', () => {
  it('jeder schreibende Aufruf hat ein Beispiel und ein schreibendes Recht', () => {
    expect(SCHREIBENDE.length).toBeGreaterThanOrEqual(20)
    for (const [name] of SCHREIBENDE) expect(BEISPIELE[name], name).toBeDefined()
    for (const name of Object.keys(BEISPIELE)) expect(SCHREIB_RECHTE.has(FERN_AUFRUFE.get(name)?.recht ?? 'person'), name).toBe(true)
  })
})

describe('Rechte je schreibendem Aufruf', () => {
  it.each(MITGESTALTEN)('%s: Besitzerin und Co-Creator schreiben, Leserin 403', async (aufruf) => {
    const { schluessel } = await geraet()
    for (const lib of ['lib-eigen', 'lib-ko']) {
      expect((await rufe(schluessel, aufruf, lib)), `${aufruf} ${lib}`).toMatchObject({ status: 200, body: { ok: true } })
    }
    expect(h.aufrufe.length).toBeGreaterThanOrEqual(2)
    expect(await rufe(schluessel, aufruf, 'lib-lesen')).toMatchObject({ status: 403, body: { fehler: 'kein-zugriff' } })
  })

  it.each(EIGENES)('%s: auch eine Leserin schreibt Eigenes', async (aufruf) => {
    const { schluessel } = await geraet()
    expect((await rufe(schluessel, aufruf, 'lib-lesen')).status).toBe(200)
  })

  it.each(SCHREIBENDE.map(([n]) => n))('%s: fremde Library 403, widerrufen 401, ohne Schreiben', async (aufruf) => {
    const { schluessel, kennung } = await geraet()
    expect(await rufe(schluessel, aufruf, 'lib-fremd')).toMatchObject({ status: 403, body: { fehler: 'kein-zugriff' } })
    await geraetWiderrufen(PERSON, kennung)
    expect(await rufe(schluessel, aufruf, 'lib-eigen')).toMatchObject({ status: 401, body: { fehler: 'schluessel-ungueltig' } })
    expect(h.aufrufe).toHaveLength(0)
  })
})

describe('Was die Web-Instanz selbst setzt', () => {
  it('Twin: Library aus der Pruefung, Person des Schluessels', async () => {
    const { schluessel } = await geraet()
    await rufe(schluessel, 'twins.schreibeArtefakt', 'lib-ko')
    expect(h.aufrufe[0].args[0]).toMatchObject({ libraryId: 'lib-ko', kopf: { userEmail: PERSON, sourceName: 'a.pdf' } })
  })

  it('Vektor: libraryId und user von der Web-Instanz, erst Entwurf (H4b-4), falsche Laenge 400', async () => {
    const { schluessel } = await geraet()
    await rufe(schluessel, 'index.upsertVectors', 'lib-eigen')
    expect((h.aufrufe[0].args[1] as Array<Record<string, unknown>>)[0]).toMatchObject({ libraryId: 'lib-eigen', user: PERSON, publicationStatus: 'draft' })
    BEISPIELE['index.upsertVectors'] = { dimension: 8, modell: 'voyage-3-large', vectors: [{ _id: 'x', kind: 'chunk', fileId: 'd', embedding: [1, 2] }] }
    expect((await rufe(schluessel, 'index.upsertVectors', 'lib-eigen')).status).toBe(400)
  })

  it('Index (H4b-4): Modell und Dimension der Library, Freigabe, Status aus dem gespeicherten Meta-Dokument', async () => {
    const { schluessel } = await geraet()
    const vektoren = [{ _id: 'd-0', kind: 'chunk', fileId: 'd', embedding: [0, 1, 0, 0, 0, 0, 0, 0] }]
    for (const [falsch, meldung] of [[{ modell: 'anderes' }, /Einbettungsmodell/], [{ modell: undefined }, /modell/], [{ dimension: 16 }, /Dimension 16/]] as const) {
      BEISPIELE['index.upsertVectors'] = Object.assign({ dimension: 8, modell: 'voyage-3-large', vectors: vektoren }, falsch)
      const r = await rufe(schluessel, 'index.upsertVectors', 'lib-eigen')
      expect(r).toMatchObject({ status: 400, body: { fehler: 'anfrage-ungueltig' } })
      expect(String((r.body as { meldung: string }).meldung)).toMatch(meldung)
    }
    BEISPIELE['index.upsertVectorMeta'] = { dimension: 8, modell: 'voyage-3-large', metaDoc: { fileId: 'd', docMetaJson: { freigabe: 'intern', url: 'https://blob.example.org/a.pdf' } } }
    expect(await rufe(schluessel, 'index.upsertVectorMeta', 'lib-eigen')).toMatchObject({ status: 400 })
    BEISPIELE['index.upsertVectorMeta'] = { dimension: 8, modell: 'voyage-3-large', metaDoc: { fileId: 'd', docMetaJson: { freigabe: 'intern', url: 'a.pdf' } } }
    expect(await rufe(schluessel, 'index.upsertVectorMeta', 'lib-eigen')).toMatchObject({ status: 200, body: { ok: true, freigabe: 'intern' } })
    expect(h.aufrufe.filter((a) => a.was !== 'index.upsertVectorMeta')).toHaveLength(0)
    expect(await rufe(schluessel, 'index.statusSpiegeln', 'lib-eigen')).toMatchObject({ status: 200, body: { ok: true, status: 'draft', abschnitte: 3 } })
    expect(h.aufrufe.at(-1)?.args.slice(1)).toEqual(['d', 'draft'])
  })

  it('Frage: Kennfelder lassen sich nicht aendern', async () => {
    const { schluessel } = await geraet()
    BEISPIELE['fragen.teilweiseAendern'] = { queryId: 'q1', felder: { userEmail: 'jemand@example.org' } }
    expect(await rufe(schluessel, 'fragen.teilweiseAendern', 'lib-eigen')).toMatchObject({ status: 400, body: { fehler: 'anfrage-ungueltig' } })
    expect(h.aufrufe).toHaveLength(0)
  })

  it('Vorlage (H3b): Kennung, Library und Person von der Web-Instanz; fremde Felder 400', async () => {
    const { schluessel } = await geraet()
    await rufe(schluessel, 'vorlagen.legeAn', 'lib-ko')
    expect(h.aufrufe[0].args[0]).toMatchObject({ _id: 'lib-ko:vortrag', libraryId: 'lib-ko', user: PERSON, version: 1 })
    await rufe(schluessel, 'vorlagen.aendere', 'lib-ko')
    expect(h.aufrufe[1].args.slice(0, 2)).toEqual(['x:vortrag', 'lib-ko'])
    expect(h.aufrufe[1].args[2]).toMatchObject({ systemprompt: 'Neu', creation: undefined })
    BEISPIELE['vorlagen.legeAn'] = { vorlage: { name: 'v', libraryId: 'lib-fremd', metadata: {}, systemprompt: '', markdownBody: '' } }
    expect(await rufe(schluessel, 'vorlagen.legeAn', 'lib-ko')).toMatchObject({ status: 400, body: { fehler: 'anfrage-ungueltig' } })
    BEISPIELE['vorlagen.aendere'] = { id: 'x', aenderung: {}, leeren: ['name'], updatedAt: new Date(JETZT) }
    expect((await rufe(schluessel, 'vorlagen.aendere', 'lib-ko')).status).toBe(400)
  })
})
