/**
 * Welle Z1, Nachtrag: Das Fragen-Log nennt niemandem, wer ein Dokument
 * eingelesen oder veroeffentlicht hat, auch nicht aus alten Eintraegen.
 * Speicher und Rechte laufen echt gegen die Mongo-Attrappe; Personen erfunden.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))

import { GET as eintrag } from '@/app/api/chat/[libraryId]/queries/[queryId]/route'
import { GET as liste } from '@/app/api/chat/[libraryId]/queries/route'
import { parseFacetDefs } from '@/lib/chat/dynamic-facets'
import { fragenSpeicher, getQueryLogById } from '@/lib/db/queries-repo'
import { appendRetrievalStep } from '@/lib/logging/query-logger'
import { frageLogSicht } from '@/lib/mcp/frage-log-sicht'
import type { QueryLog } from '@/types/query-log'
import { CO, LESERIN, LIB, OWNER, rollenAnlegen } from '../api/rollen-routen.fixtures'
import { attrappe } from '../db/mongo-attrappe'

const ANNA = 'anna@example.org'
const PERSONEN = {
  user: ANNA, userEmail: ANNA, publishedBy: ANNA, erstellt_von: ANNA, im_namen_von: ANNA, quelle_erstellt_von: ANNA,
  verified_by: `human:${ANNA}`, publication: { status: 'published', publishedBy: ANNA }, docMetaJson: { title: 'T', erstellt_von: ANNA },
}
const SCHRITT = {
  indexName: 'i', stage: 'query' as const, level: 'chunk' as const,
  results: [{ id: 'd1-0', type: 'chunk' as const, score: 0.9, metadata: { fileId: 'd1', text: 'Kompost', ...PERSONEN } }, { id: 'd1-1', type: 'chunk' as const }],
}
/** Eintrag, wie er vor dieser Aenderung gespeichert wurde: am Speicher vorbei angelegt. */
async function altesLog(queryId: string, wer: { userEmail?: string; sessionId?: string }, queryType = 'question'): Promise<void> {
  await attrappe.sammlung('queries').insertOne({
    queryId, libraryId: LIB, ...wer, question: 'Was?', mode: 'concise', status: 'ok', answer: 'Erde.', createdAt: new Date(), cacheHash: 'hash-1',
    cacheParams: { libraryId: LIB, question: 'Was?', queryType }, retrieval: [SCHRITT], sources: [{ id: 'd1-0', metadata: PERSONEN }],
  })
}
function anmelden(email: string | null): void {
  h.auth.mockResolvedValue({ userId: email ? 'user-1' : null })
  h.currentUser.mockResolvedValue(email ? { emailAddresses: [{ emailAddress: email }], primaryEmailAddress: { emailAddress: email } } : null)
}
const anfrage = (pfad: string) => new NextRequest(`http://localhost/api/chat/${LIB}/${pfad}`, { headers: { 'x-session-id': 's-1' } })
const hole = (queryId: string) => eintrag(anfrage(`queries/${queryId}`), { params: Promise.resolve({ libraryId: LIB, queryId }) })

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.clearAllMocks()
  await rollenAnlegen({}, {
    publicPublishing: { isPublic: true, slugName: 'lib-a', publicName: 'Lib A' },
    chat: { embeddings: { dimensions: 1024 }, vectorStore: { collectionName: 'doc_meta_lib_a' } },
  })
})

describe('gespeicherte Eintraege gehen ohne Personen hinaus', () => {
  it.each([
    ['anonym, eigene Sitzung', null, { sessionId: 's-1' }, 'question'],
    ['anonym, fremde Themenuebersicht', null, { userEmail: ANNA }, 'toc'],
    ['Leserin, eigene Frage', LESERIN, { userEmail: LESERIN }, 'question'],
    ['Leserin, fremde Themenuebersicht', LESERIN, { userEmail: ANNA }, 'toc'],
    ['Owner in der Verwaltungssicht', OWNER, { userEmail: ANNA }, 'question'],
    ['Co-Creator in der Verwaltungssicht', CO, { sessionId: 'fremd' }, 'question'],
  ])('%s', async (_wer, email, besitz, queryType) => {
    await altesLog('q1', besitz, queryType)
    anmelden(email)
    const antwort = await hole('q1')
    expect(antwort.status).toBe(200)
    const text = await antwort.text()
    expect(text).not.toContain(ANNA)
    const log = JSON.parse(text)
    expect(log.retrieval[0].results).toEqual([
      { id: 'd1-0', type: 'chunk', score: 0.9, metadata: { fileId: 'd1', text: 'Kompost', publication: { status: 'published' }, docMetaJson: { title: 'T' } } },
      { id: 'd1-1', type: 'chunk' },
    ])
  })

  it.each([[null, { sessionId: 's-1' }], [LESERIN, { userEmail: LESERIN }]])('Liste der Fragen fuer %s', async (email, besitz) => {
    await altesLog('q1', besitz)
    anmelden(email)
    const antwort = await liste(anfrage('queries'), { params: Promise.resolve({ libraryId: LIB }) })
    const text = await antwort.text()
    expect(JSON.parse(text).items).toHaveLength(1)
    expect(text).not.toContain(ANNA)
  })

  it('Cache-Treffer, Verlauf fuer das Geraet und frage_log_lesen', async () => {
    await altesLog('q1', { userEmail: LESERIN })
    const speicher = await fragenSpeicher({ libraryId: LIB })
    const log = (await getQueryLogById({ libraryId: LIB, queryId: 'q1', userEmail: LESERIN }))!
    const alle = [await speicher.cacheTreffer('hash-1', LIB), await speicher.juengste({ userEmail: LESERIN }, { libraryId: LIB }, 5), frageLogSicht(log, true)]
    expect(JSON.stringify(alle)).toContain('q1')
    expect(JSON.stringify(alle)).not.toContain(ANNA)
  })
})

it('neue Eintraege speichern die Personen gar nicht erst; die fragende Person bleibt', async () => {
  const speicher = await fragenSpeicher({ libraryId: LIB })
  const log = { queryId: 'neu', libraryId: LIB, userEmail: LESERIN, question: 'Was?', mode: 'concise', status: 'pending', createdAt: new Date(), retrieval: [SCHRITT] } as QueryLog
  await speicher.anlegen(log)
  await appendRetrievalStep('neu', SCHRITT)
  await speicher.teilweiseAendern('neu', { status: 'ok', sources: [{ id: 'd1-0', metadata: PERSONEN }] as unknown as QueryLog['sources'] })
  const [roh] = await attrappe.sammlung('queries').find({ queryId: 'neu' }).toArray()
  expect(roh).toMatchObject({ userEmail: LESERIN, status: 'ok' })
  expect(roh.retrieval).toHaveLength(2)
  expect(JSON.stringify(roh)).toContain('Kompost')
  expect(JSON.stringify(roh)).not.toContain(ANNA)
  // Der Aufrufer rechnet mit seinen Treffern weiter; sie bleiben unberuehrt.
  expect(SCHRITT.results[0].metadata?.user).toBe(ANNA)
})

it('Personen-Felder werden nie Facette, auch wenn eine Library sie so einstellt', async () => {
  const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const facets = ['user', 'erstellt_von', 'published_by', 'thema'].map((metaKey) => ({ metaKey, type: 'string' }))
  const lib = await rollenAnlegen({ id: 'lib-facetten' }, { chat: { gallery: { facets } } })
  const keys = parseFacetDefs(lib).map((d) => d.metaKey)
  expect(keys).toContain('thema')
  expect(keys.filter((k) => ['user', 'erstellt_von', 'published_by'].includes(k))).toEqual([])
  expect(warnung).toHaveBeenCalledTimes(3)
})
