/**
 * Welle Z1: Wer nicht mitgestaltet, bekommt aus keiner Lese-Route Namen oder
 * E-Mail-Adressen; Mitgestaltende bekommen Namen, nie Adressen.
 * Rechte echt gegen die Mongo-Attrappe; Personen sind erfunden.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
const h = vi.hoisted(() => ({
  auth: vi.fn(), currentUser: vi.fn(), getByFileIds: vi.fn(), findDocs: vi.fn(), findDocsGrouped: vi.fn(),
  findMetaDocBySlug: vi.fn(), twins: vi.fn(), clerkNamen: vi.fn(),
}))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/repositories/vector-repo', () => ({
  getMetaByFileId: async () => EINTRAG, getByFileIds: h.getByFileIds, findDocs: h.findDocs, findDocsGrouped: h.findDocsGrouped, getCollectionNameForLibrary: () => 'x', distinctViewTypes: async () => [],
}))
vi.mock('@/lib/repositories/index-meta-lesen', () => ({
  countMetaDocs: async () => 1, findMetaDocBySlug: h.findMetaDocBySlug, listMetaDocsForSlugScan: async () => [],
}))
vi.mock('@/lib/repositories/index-ort', () => ({ indexOrtFuer: () => ({ art: 'attrappe' }) }))
vi.mock('@/lib/repositories/shadow-twin-repo', async (original) => ({
  ...(await original<typeof import('@/lib/repositories/shadow-twin-repo')>()), getShadowTwinsBySourceIds: h.twins,
}))
vi.mock('@/lib/library-access/mitglieder-fuer-begleitung', () => ({ clerkNamen: h.clerkNamen }))
vi.mock('@/lib/storage/server-provider', () => ({ getServerProvider: async () => ({}) }))

import { GET as docs } from '@/app/api/chat/[libraryId]/docs/route'
import { GET as docMeta } from '@/app/api/chat/[libraryId]/doc-meta/route'
import { GET as docBySlug } from '@/app/api/chat/[libraryId]/doc-by-slug/route'
import { GET as docTranslations } from '@/app/api/library/[libraryId]/doc-translations/route'
import { GET as personen } from '@/app/api/library/[libraryId]/stueck-personen/route'
import { POST as melden } from '@/app/api/library/[libraryId]/stueck-ereignisse/route'
import { CO, LIB, NICHT_MITGESTALTEN, OWNER, rollenAnlegen } from '../api/rollen-routen.fixtures'
import { attrappe } from '../db/mongo-attrappe'

const FREMD = 'fremd@example.org'
const ANNA = 'anna@example.org'
const params = { params: Promise.resolve({ libraryId: LIB }) }
const url = (pfad: string) => new NextRequest(`http://localhost/api/${pfad}`)

/** Aelterer oder fremder Eintrag, bei dem alles an der falschen Stelle steht. */
const EINTRAG = {
  fileId: 'datei-1', fileName: 'a.pdf', user: ANNA, erstellt_von: ANNA, im_namen_von: ANNA, quelle_erstellt_von: ANNA,
  docMetaJson: {
    title: 'T', slug: 'a', erstellt_von: ANNA, im_namen_von: ANNA, quelle_erstellt_von: ANNA, verified_by: `human:${ANNA}`,
    translations: { detail: { en: { title: 'T EN' } } },
    translationOverrides: { en: { fields: { title: { value: 'T EN', sourceHash: 'x', by: ANNA, at: 't' } }, sections: [{ index: 0, value: 'S', sourceHash: 'y', by: 'Anna Beispiel', at: 't' }] } },
    testimonialWriteKey: 'geheim', publication: { status: 'published', publishedBy: ANNA },
  },
}
const reiter = () => docTranslations(url(`library/${LIB}/doc-translations?fileId=datei-1`), params)
function anmelden(email: string | null): void {
  h.auth.mockResolvedValue({ userId: email ? 'user-1' : null })
  h.currentUser.mockResolvedValue(email ? { emailAddresses: [{ emailAddress: email }], primaryEmailAddress: { emailAddress: email } } : null)
}

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.clearAllMocks()
  await rollenAnlegen({}, {
    publicPublishing: { isPublic: true, slugName: 'lib-a', publicName: 'Lib A' },
    chat: { embeddings: { dimensions: 1024 }, vectorStore: { collectionName: 'doc_meta_lib_a' }, gallery: { groupByField: 'group_name' } },
  })
  h.getByFileIds.mockResolvedValue(new Map([['datei-1', EINTRAG]]))
  h.findMetaDocBySlug.mockResolvedValue(EINTRAG)
  h.findDocs.mockResolvedValue({ items: [], total: 0 })
  h.findDocsGrouped.mockResolvedValue({ groups: [], totalGroups: 0, totalDocs: 0 })
  h.twins.mockResolvedValue(new Map())
  h.clerkNamen.mockResolvedValue(new Map())
})

describe.each<{ email: string | null }>([null, FREMD, ...NICHT_MITGESTALTEN].map((email) => ({ email })))('Lese-Routen fuer $email', ({ email }) => {
  it('doc-meta und doc-by-slug nennen keine Adresse', async () => {
    anmelden(email)
    for (const antwort of [await docMeta(url(`chat/${LIB}/doc-meta?fileId=datei-1`), params), await docBySlug(url(`chat/${LIB}/doc-by-slug?slug=a`), params)]) {
      expect(antwort.status).toBe(200)
      const text = await antwort.text()
      expect(text).toContain('"title":"T"')
      expect(text).toContain('"status":"published"')
      expect(text).toContain('T EN')
      expect(text).not.toContain('@')
      expect(text).not.toMatch(/Anna Beispiel|translationOverrides/)
    }
  })

  it('Uebersetzungs-Reiter: Gaeste sehen die Korrektur ohne Person, Fremde nichts', async () => {
    anmelden(email)
    const antwort = await reiter()
    if (email === null || email === FREMD) return expect(antwort.status).toBe(email ? 403 : 401)
    const text = await antwort.text()
    expect(text).toContain('"manual":{"at":"t"}')
    expect(text).not.toMatch(/@|Anna Beispiel/)
  })

  it('stueck-personen ist gesperrt', async () => {
    anmelden(email)
    expect((await personen(url(`library/${LIB}/stueck-personen?sourceId=datei-1`), params)).status).toBe(email ? 403 : 401)
    expect(h.twins).not.toHaveBeenCalled()
  })
})

it.each([OWNER, CO])('%s gestaltet mit und sieht, wer eine Uebersetzung korrigiert hat', async (email) => {
  anmelden(email)
  for (const antwort of [await docMeta(url(`chat/${LIB}/doc-meta?fileId=datei-1`), params), await docBySlug(url(`chat/${LIB}/doc-by-slug?slug=a`), params)]) {
    expect((await antwort.json()).docMetaJson.translationOverrides.en.fields.title.by).toBe(ANNA)
  }
  expect(await (await reiter()).text()).toContain(ANNA)
  // Vorschau „So sehen es Fremde“: wie fuer Besucher.
  expect(await (await docMeta(url(`chat/${LIB}/doc-meta?fileId=datei-1&ansicht=fremde`), params)).text()).not.toContain('@')
})

it('doc-by-slug: das Moderations-Geheimnis einer oeffentlichen Library bleibt bei Owner und Moderation', async () => {
  const hole = async (email: string | null) => { anmelden(email); return (await docBySlug(url(`chat/${LIB}/doc-by-slug?slug=a`), params)).text() }
  expect(await hole(null)).not.toContain('geheim')
  expect(await hole(OWNER)).toContain('geheim')
})

describe('docs?groupBy', () => {
  const gruppiert = (feld: string) => docs(url(`chat/${LIB}/docs?groupBy=${feld}&groupOffset=0&groupsLimit=5`), params)
  it('nach Personen-Feldern oder unbekannten Feldern: 400, ohne Abfrage', async () => {
    anmelden(null)
    for (const feld of ['user', 'erstellt_von', 'im_namen_von', 'quelle_erstellt_von', 'docMetaJson.erstellt_von', 'irgendwas']) {
      expect((await gruppiert(feld)).status, feld).toBe(400)
    }
    expect(h.findDocsGrouped).not.toHaveBeenCalled()
  })
  it('Jahr, Kategorie und das eingestellte Feld gehen wie bisher', async () => {
    anmelden(null)
    for (const feld of ['year', 'category', 'group_name']) expect((await gruppiert(feld)).status, feld).toBe(200)
  })
})

describe('stueck-personen fuer Mitgestaltende', () => {
  const twin = (meta: string) => new Map([['datei-1', {
    sourceName: 'a.pdf', artifacts: { transcript: {}, transformation: { bericht: { de: { markdown: `---\n${meta}\n---\nText`, updatedAt: 'x' } } } },
  }]])
  const hole = async (email: string) => {
    anmelden(email)
    const antwort = await personen(url(`library/${LIB}/stueck-personen?sourceId=datei-1&name=a.pdf`), params)
    expect(antwort.status).toBe(200)
    return antwort.json()
  }
  it.each([OWNER, CO])('%s sieht Namen; ohne hinterlegten Namen nie die Adresse', async (email) => {
    h.twins.mockResolvedValue(twin(`erstellt_von: "${ANNA}"\nquelle_erstellt_von: "bert@example.org"`))
    h.clerkNamen.mockResolvedValue(new Map([[ANNA, 'Anna Beispiel']]))
    expect(await hole(email)).toEqual({ hochgeladen: { stand: 'ohne_name' }, aufbereitet: { stand: 'bekannt', name: 'Anna Beispiel' } })
  })
  it('ohne Angabe: nicht bekannt; ohne Twin: noch nicht aufbereitet', async () => {
    h.twins.mockResolvedValue(twin('type: x'))
    expect(await hole(OWNER)).toEqual({ hochgeladen: { stand: 'unbekannt' }, aufbereitet: { stand: 'unbekannt' } })
    h.twins.mockResolvedValue(new Map())
    expect(await hole(OWNER)).toEqual({ hochgeladen: { stand: 'unbekannt' }, aufbereitet: { stand: 'noch_nicht' } })
  })
})

describe('stueck-ereignisse (Meldung aus dem Browser)', () => {
  const melde = (body: unknown) => melden(new NextRequest(`http://localhost/api/library/${LIB}/stueck-ereignisse`, { method: 'POST', body: JSON.stringify(body) }), params)
  it('nimmt die Person aus der Sitzung, nie aus der Anfrage; danach steht sie als Hochladerin fest', async () => {
    anmelden(CO)
    expect((await melde({ aktion: 'hochgeladen', sourceId: 'datei-1', name: 'a.pdf', userEmail: ANNA, person: ANNA })).status).toBe(200)
    const eintraege = await attrappe.sammlung('aktions_protokoll').find({}).toArray()
    expect(eintraege).toHaveLength(1)
    expect(JSON.stringify(eintraege)).not.toContain(ANNA)
    h.clerkNamen.mockResolvedValue(new Map([[CO, 'Cora Beispiel']]))
    const antwort = await personen(url(`library/${LIB}/stueck-personen?sourceId=datei-1&name=a.pdf`), params)
    expect((await antwort.json()).hochgeladen).toEqual({ stand: 'bekannt', name: 'Cora Beispiel' })
  })
  it('Fremde duerfen nichts melden; Aufbereiten und Unsinn nimmt sie nicht an', async () => {
    anmelden(FREMD)
    expect((await melde({ aktion: 'hochgeladen', sourceId: 'x' })).status).toBe(403)
    anmelden(CO)
    expect((await melde({ aktion: 'aufbereitet', sourceId: 'x' })).status).toBe(400)
  })
})
