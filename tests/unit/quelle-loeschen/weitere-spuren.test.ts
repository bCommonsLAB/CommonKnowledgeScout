/**
 * Weitere Spuren beim Loeschen (shadow-twin-contracts §10): ohne Auswahl bleibt
 * alles stehen und wird genannt; Gewaehltes geht vor der Quelle weg; andere
 * Libraries bleiben unberuehrt. Repos echt gegen die Mongo-Attrappe.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Library } from '@/types/library'
import { speicher } from './quelle-loeschen.fixtures'

const h = vi.hoisted(() => ({
  index: new Map<string, Record<string, unknown>>(), korb: vi.fn(async (_id: string) => undefined), sammeldateien: [] as unknown[],
  spuren: vi.fn(async () => ({ twins: 1, indexEintraege: 1, medien: 0, auftraege: 0, uebrig: [], hinweise: [] })), ort: 'mongodb',
}))
vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/chat/loader', () => ({ loadLibraryChatContext: async () => null }))
vi.mock('@/lib/db/umsetzung', async (original) => ({
  ...(await original<object>()), brauchtMongoForm: () => true, verlangeMongoDb: () => undefined,
  waehleUmsetzung: async (u: Record<string, () => unknown>) => (h.ort === 'mongodb' ? u.mongodb() : (u[h.ort] ?? u.mongodb)()),
}))
vi.mock('@/lib/repositories/vector-repo', () => ({ getByFileIds: async (_o: unknown, ids: string[]) => new Map(ids.filter((i) => h.index.has(i)).map((i) => [i, h.index.get(i)])) }))
vi.mock('@/lib/repositories/index-ort', () => ({ indexOrtFuer: () => ({}) }))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({ getShadowTwinsBySourceIds: async () => new Map() }))
vi.mock('@/lib/repositories/shadow-twin-sammeldatei', () => ({ findeSammeldateienMitQuelle: async () => h.sammeldateien }))
vi.mock('@/lib/repositories/external-jobs-wartung-repo', () => ({ findeAuftraegeZuQuellen: async () => [], entferneAuftragsInhalt: vi.fn() }))
vi.mock('@/lib/storage/inbox/inbox-provider-entry', () => ({ getInboxProvider: async () => ({ deleteItem: h.korb }) }))
vi.mock('@/lib/quelle-loeschen/spuren-entfernen', () => ({ entferneSpuren: h.spuren, grundAus: (e: unknown) => (e instanceof Error ? e.message : String(e)) }))
vi.mock('@/lib/urheberschaft/ereignisse-schreiben', () => ({ meldeGeloescht: async () => undefined }))
import '../db/mongo-attrappe-p3'

import { loescheQuelle } from '@/lib/quelle-loeschen/quelle-loeschen'
import { SPUR_ARTEN, leseMitloeschen, type SpurArt } from '@/lib/quelle-loeschen/spuren-arten'
import { ermittleVorschau } from '@/lib/quelle-loeschen/vorschau'
import { attrappe } from '../db/mongo-attrappe'

const BASE = { library: { id: 'lib', config: {} } as unknown as Library, userEmail: 'person@example.org' }
const STAND = new Date('2026-11-01T08:00:00.000Z')
const T = { queries: 'queries', chats: 'chats', durchlaeufe: 'wizard_sessions', relationen: 'doc_relations__lib', berichte: 'overlap_reports', erfassungen: 'wizard_submissions', kommentare: 'source_comments', sterne: 'source_user_states', protokoll: 'aktions_protokoll' }
const zahlen = () => Object.fromEntries(Object.entries(T).map(([k, name]) => [k, attrappe.sammlung(name).docs.length]))
const neu = () => speicher([['q1', 'root', 'a.pdf'], ['q2', 'root', 'b.pdf']])
const lauf = (provider: ReturnType<typeof neu>['provider'], mitloeschen?: SpurArt[]) => loescheQuelle({ ...BASE, provider, itemId: 'q1', mitloeschen })

beforeEach(async () => {
  vi.clearAllMocks()
  h.ort = 'mongodb'
  h.sammeldateien = []
  attrappe.leeren()
  h.index.clear()
  h.index.set('q1', { fileId: 'q1', docMetaJson: { korrektur_stand: STAND.toISOString() } })
  const frage = (queryId: string, libraryId: string, fileId: string) => ({ queryId, libraryId, question: 'Private Frage', answer: 'Private Antwort', status: 'ok', createdAt: STAND, references: [{ fileId }], chatId: `c-${libraryId}-${fileId}`, userEmail: 'andere@example.org' })
  const ohneQuelle = (queryId: string, felder: object) => ({ ...frage(queryId, 'lib', 'q1'), references: [], ...felder })
  const erfassung = (libraryId: string, id: string, itemId: string, fileName = 'x.pdf') => ({ libraryId, status: 'published', markdownBody: 'voller Text', events: [{ type: 'status', note: `Veroeffentlicht: ${id}` }], binaryRefs: [{ itemId, fileName }] })
  await attrappe.sammlung(T.queries).insertMany([frage('f1', 'lib', 'q1'), frage('f2', 'lib', 'q2'), frage('f3', 'lib-2', 'q1'),
    ohneQuelle('davor', { createdAt: new Date(0) }), ohneQuelle('danach', { createdAt: new Date(STAND.getTime() + 1) }), ohneQuelle('ohne-chat', { chatId: undefined })])
  await attrappe.sammlung(T.chats).insertMany([['lib', 'q1'], ['lib', 'q2'], ['lib-2', 'q1']].map(([libraryId, id]) => ({ chatId: `c-${libraryId}-${id}`, libraryId, title: 'Privater Titel' })))
  await attrappe.sammlung(T.durchlaeufe).insertMany([['lib', 'q1'], ['lib', 'q2'], ['lib-2', 'q1']].map(([libraryId, id]) => ({ sessionId: `s-${libraryId}-${id}`, libraryId, jobIds: [], events: [{ fileIds: { savedItemId: id } }] })))
  await attrappe.sammlung(T.relationen).insertMany([{ libraryId: 'lib', sourceFileId: 'q1', targetFileId: 'q2' }, { libraryId: 'lib', sourceFileId: 'q2', targetFileId: 'q1' }, { libraryId: 'lib', sourceFileId: 'q2', targetFileId: 'q3' }])
  await attrappe.sammlung(T.berichte).insertMany([{ libraryId: 'lib', createdAt: STAND }, { libraryId: 'lib', createdAt: new Date(0) }, { libraryId: 'lib-2', createdAt: STAND }])
  for (const e of [erfassung('lib', 'q1', 'blob-allein'), erfassung('lib', 'mongo-shadow-twin:lib::q1::transcript::de::', 'blob-geteilt'), erfassung('lib', 'q2', 'blob-geteilt', 'a.pdf'), erfassung('lib-2', 'q1', 'blob-fremd')]) await attrappe.sammlung(T.erfassungen).insertOne(e)
  for (const [libraryId, fileId] of [['lib', 'q1'], ['lib', 'q2'], ['lib-2', 'q1']]) {
    await attrappe.sammlung(T.kommentare).insertOne({ libraryId, fileId, body: 'x' })
    await attrappe.sammlung(T.sterne).insertOne({ libraryId, fileId, userEmail: 'andere@example.org', state: 'favorite' })
  }
  await attrappe.sammlung(T.protokoll).insertMany([
    { libraryId: 'lib', sourceId: 'q1', begruendung: 'warum', ergebnis: { auszug: 'Text' } }, { libraryId: 'lib', ereignisse: [{ sourceId: 'q1' }], fehler: 'Text' },
    { libraryId: 'lib', ereignisse: [{ sourceId: 'q1' }] }, { libraryId: 'lib-2', sourceId: 'q1', ergebnis: { auszug: 'Text' } },
  ])
})

const ALLE = [
  { art: 'antworten', anzahl: 1 }, { art: 'folgeantworten', anzahl: 1 }, { art: 'chattitel', anzahl: 1 }, { art: 'beziehungen', anzahl: 2 }, { art: 'berichte', anzahl: 1 }, { art: 'erfassungen', anzahl: 2 },
  { art: 'durchlaeufe', anzahl: 1 },
  { art: 'kommentare', anzahl: 1 }, { art: 'sterne', anzahl: 1 }, { art: 'protokoll', anzahl: 2 },
]

describe('weitere Spuren', () => {
  it('Vorschau zaehlt nur, nennt Sammeldateien mit Ort und keine Inhalte oder Personen', async () => {
    h.sammeldateien = [{ sourceId: 's', sourceName: 'Sammlung.md' }]
    const { provider } = neu()
    Object.assign(provider, { getPathById: async () => '/Ordner/Sammlung.md' })
    const vorher = zahlen()
    const v = await ermittleVorschau({ ...BASE, provider, itemIds: ['q1'] })
    expect(v).toMatchObject({ dateien: 1, weitere: ALLE, nichtPruefbar: [], gesperrt: null, papierkorb: null, sammeldateien: [{ name: 'Sammlung.md', ort: '/Ordner/Sammlung.md' }] })
    expect(v.hinweise).toEqual([expect.stringMatching(/1 weitere Auswertung\./), expect.stringMatching(/1 Einreichung .* gleichem Namen/)])
    expect(JSON.stringify(v)).not.toMatch(/Privat|example\.org|voller Text/)
    expect([zahlen(), provider.deleteItem.mock.calls]).toEqual([vorher, []])
  })

  it('ohne Auswahl bleibt alles stehen und wird genannt', async () => {
    const { items, provider } = neu()
    const vorher = JSON.stringify(Object.values(T).map((n) => attrappe.sammlung(n).docs))
    expect(await lauf(provider)).toMatchObject({ mitgeloescht: [], geblieben: ALLE })
    expect(items.has('q1')).toBe(false)
    expect(JSON.stringify(Object.values(T).map((n) => attrappe.sammlung(n).docs))).toBe(vorher)
  })

  it('alles gewaehlt: nur diese Quelle in dieser Library; Verbrauch und Protokoll-Kopf bleiben', async () => {
    const { provider } = neu()
    expect(await lauf(provider, [...SPUR_ARTEN])).toMatchObject({ mitgeloescht: expect.arrayContaining(ALLE), geblieben: [] })
    expect(zahlen()).toEqual({ queries: 6, chats: 3, durchlaeufe: 2, relationen: 1, berichte: 2, erfassungen: 2, kommentare: 2, sterne: 2, protokoll: 4 })
    const fragen = attrappe.sammlung(T.queries).docs
    expect(fragen.find((f) => f.queryId === 'f1')).toMatchObject({ question: '', nurVerbrauch: true })
    expect(fragen.filter((f) => f.answer === 'Private Antwort').map((f) => f.queryId)).toEqual(['f2', 'f3', 'davor', 'ohne-chat'])
    expect(attrappe.sammlung(T.chats).docs.map((c) => c.title)).toEqual(['Titel entfernt', 'Privater Titel', 'Privater Titel'])
    expect(attrappe.sammlung(T.protokoll).docs.map((d) => [d.libraryId, 'ergebnis' in d || 'fehler' in d])).toEqual([['lib', false], ['lib', false], ['lib', false], ['lib-2', true]])
    expect(attrappe.sammlung(T.protokoll).docs[0].begruendung).toBe('warum')
    // Das geteilte Original nutzt noch eine andere Einreichung.
    expect(h.korb.mock.calls).toEqual([['blob-allein']])
  })

  it('nur das Gewaehlte geht weg', async () => {
    const e = await lauf(neu().provider, ['kommentare'])
    expect(e.mitgeloescht).toEqual([{ art: 'kommentare', anzahl: 1 }])
    expect(e.geblieben.map((g) => g.art)).toEqual(SPUR_ARTEN.filter((a) => a !== 'kommentare'))
    expect(attrappe.sammlung(T.sterne).docs).toHaveLength(3)
  })

  it('Chat-Titel und Folgeantworten gehen vor den Antworten weg: danach waeren sie nicht mehr zuordenbar', async () => {
    const e = await lauf(neu().provider, ['antworten', 'folgeantworten', 'chattitel'])
    expect(e.mitgeloescht.map((m) => m.art)).toEqual(['folgeantworten', 'chattitel', 'antworten'])
  })

  it('Teilfehler: laut, nennt das schon Geloeschte, die Quelle und ihr Twin bleiben', async () => {
    h.korb.mockRejectedValueOnce(new Error('Ablage weg'))
    const { items, provider } = neu()
    await expect(lauf(provider, ['antworten', 'erfassungen'])).rejects.toThrow(/Einreichungen konnten nicht.*Ablage weg.*Schon gelöscht: 1 gespeicherte Antwort\. .*noch da/)
    expect(items.has('q1')).toBe(true)
    expect(h.spuren).not.toHaveBeenCalled()
    expect(attrappe.sammlung(T.erfassungen).docs).toHaveLength(4)

    provider.deleteItem.mockRejectedValueOnce(new Error('gesperrt'))
    await expect(lauf(provider, ['kommentare'])).rejects.toThrow(/gesperrt.*Schon gelöscht: 1 Kommentar\./)
    expect(h.spuren).not.toHaveBeenCalled()
  })

  it('nicht pruefbar: wird genannt; gewaehlt bricht es vor dem ersten Loeschen ab', async () => {
    const kaputt = vi.spyOn(attrappe.sammlung(T.relationen), 'countDocuments').mockRejectedValue(new Error('Datenbank weg'))
    const { items, provider } = neu()
    await expect(lauf(provider, ['antworten', 'beziehungen'])).rejects.toThrow(/Beziehungen: Datenbank weg.*Nichts gelöscht/)
    expect(items.has('q1')).toBe(true)
    expect(attrappe.sammlung(T.queries).docs.some((d) => d.nurVerbrauch)).toBe(false)
    expect((await lauf(provider)).nichtPruefbar).toEqual([{ art: 'beziehungen', grund: 'Datenbank weg' }])
    kaputt.mockRestore()
  })

  it('verbundene Library: keine Art gilt als geprueft', async () => {
    h.ort = 'webInstanz'
    const e = await lauf(neu().provider)
    expect([e.geblieben, e.nichtPruefbar.map((n) => n.art)]).toEqual([[], [...SPUR_ARTEN]])
  })

  it('unbekannte Art ist ein Fehler', () => {
    expect(leseMitloeschen(undefined)).toEqual([])
    expect(leseMitloeschen(['sterne', 'sterne'])).toEqual(['sterne'])
    for (const falsch of ['antworten', ['alles'], null, {}]) expect(() => leseMitloeschen(falsch)).toThrow(/kennt nur/)
  })
})
