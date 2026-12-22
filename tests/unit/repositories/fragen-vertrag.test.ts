/**
 * Contract-Test `queries` (Welle P3): Fragen-Log und Antwort-Cache ueber die
 * Fassaden `db/queries-repo`, `-popular`, `-verbrauch`, gegen MongoDB
 * (Attrappe) und PostgreSQL (PGlite, optional Server). Die Verwaltungssicht
 * steht in `fragen-verwaltung-vertrag.test.ts`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))
vi.mock('@/lib/chat/loader', () => ({ loadLibraryChatContext: async () => null }))
import '../db/mongo-attrappe-p3'

import {
  appendRetrievalStep, deleteQueryLog, findQueryByQuestionAndContext, getQueryLogById, insertQueryLog, listRecentQueries, updateQueryLogPartial,
} from '@/lib/db/queries-repo'
import { listPopularQuestions } from '@/lib/db/queries-popular'
import { listVerbrauchZeilen } from '@/lib/db/queries-verbrauch'
import { vertragsTreiber } from './vertrag-treiber'

/** `documentCount` reicht die Stream-Route am Typ vorbei durch (siehe insertQueryLog). */
type Eingabe = Parameters<typeof insertQueryLog>[0]

const ANNA = 'anna@example.org'
const pause = () => new Promise((r) => setTimeout(r, 5))

/** Ein Log mit festem Kontext (gleiche Frage → gleicher Cache-Hash). */
function frage(question: string, extra: Record<string, unknown> = {}) {
  return insertQueryLog({ libraryId: 'lib-1', chatId: 'chat-1', userEmail: ANNA, question, mode: 'concise', documentCount: 3, llmModel: 'm', ...extra } as Eingabe)
}

describe.each(vertragsTreiber(['queries']))('queries: $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(() => treiber.leeren())

  it('legt an, haengt Schritte an, aendert teilweise und liest mit der Leser-Regel', async () => {
    const id = await frage('Was ist Kompost?')
    const start = new Date('2026-12-01T10:00:00Z')
    await appendRetrievalStep(id, { indexName: 'i', stage: 'embed', level: 'question', startedAt: start })
    await appendRetrievalStep(id, { indexName: 'i', stage: 'cache_check', level: 'answer', cacheFound: false })
    await updateQueryLogPartial(id, { status: 'ok', answer: 'Erde.', queryId: 'falsch', createdAt: new Date(0) })
    const log = (await getQueryLogById({ libraryId: 'lib-1', queryId: id, userEmail: ANNA }))!
    expect(log).toMatchObject({ queryId: id, libraryId: 'lib-1', chatId: 'chat-1', userEmail: ANNA, status: 'ok', answer: 'Erde.', mode: 'concise' })
    expect(log.createdAt.getTime()).toBeGreaterThan(0)
    expect(log.retrieval).toEqual([
      { indexName: 'i', stage: 'embed', level: 'question', startedAt: start },
      { indexName: 'i', stage: 'cache_check', level: 'answer', cacheFound: false },
    ])
    expect(log.cacheParams).toMatchObject({ libraryId: 'lib-1', question: 'Was ist Kompost?', queryType: 'question', documentCount: 3, llmModel: 'm' })
    expect(log.cacheHash).toMatch(/^[0-9a-f]{64}$/)
    expect(log).not.toHaveProperty('_id')
    expect(await getQueryLogById({ libraryId: 'lib-1', queryId: id, userEmail: 'bert@example.org' })).toBeNull()
    expect(await getQueryLogById({ libraryId: 'lib-2', queryId: id, userEmail: ANNA })).toBeNull()

    const toc = await frage('Themen', { queryType: 'toc', sessionId: undefined })
    const fremd = (await getQueryLogById({ libraryId: 'lib-1', queryId: toc, sessionId: 's-9' }))!
    expect(fremd.queryId).toBe(toc)
    expect(fremd).not.toHaveProperty('userEmail')
  })

  it('listet juengste eigene Logs je Chat oder Library und loescht nur berechtigt', async () => {
    const a = await frage('Erste')
    await pause()
    const b = await frage('Zweite', { chatId: 'chat-2' })
    await pause()
    const anonym = await insertQueryLog({ libraryId: 'lib-1', chatId: 'chat-1', sessionId: 's-1', question: 'Anonym', mode: 'concise', documentCount: 3 } as Eingabe)
    expect((await listRecentQueries({ libraryId: 'lib-1', userEmail: ANNA })).map((q) => q.queryId)).toEqual([b, a])
    expect((await listRecentQueries({ libraryId: 'x', userEmail: ANNA, chatId: 'chat-1' })).map((q) => q.queryId)).toEqual([a])
    expect((await listRecentQueries({ libraryId: 'lib-1', sessionId: 's-1' })).map((q) => q.queryId)).toEqual([anonym])
    expect(await listRecentQueries({ libraryId: 'lib-1', userEmail: ANNA, limit: 1 })).toHaveLength(1)
    const [eintrag] = await listRecentQueries({ libraryId: 'lib-1', userEmail: ANNA, chatId: 'chat-1' })
    expect(eintrag).toMatchObject({ queryId: a, question: 'Erste', status: 'pending', queryType: 'question' })
    await expect(listRecentQueries({ libraryId: 'lib-1' })).rejects.toThrow('userEmail oder sessionId')

    expect(await deleteQueryLog(a, 'bert@example.org')).toBe(false)
    expect(await deleteQueryLog(a, ANNA)).toBe(true)
    expect(await deleteQueryLog(anonym, undefined, 's-1')).toBe(true)
    expect(await deleteQueryLog(b, undefined, undefined, 'lib-2')).toBe(false)
    expect(await deleteQueryLog(b, undefined, undefined, 'lib-1')).toBe(true)
    await expect(deleteQueryLog(b)).rejects.toThrow('userEmail oder sessionId')
  })

  it('findet den juengsten Cache-Treffer nur mit Antwort und nicht verworfen', async () => {
    const a = await frage('Wie kompostiere ich?')
    const hash = (await getQueryLogById({ libraryId: 'lib-1', queryId: a, userEmail: ANNA }))!.cacheHash!
    const suche = { libraryId: 'lib-1', question: 'egal', cacheHash: hash }
    expect(await findQueryByQuestionAndContext(suche)).toBeNull()
    await updateQueryLogPartial(a, { status: 'ok', answer: 'So.' })
    expect((await findQueryByQuestionAndContext(suche))?.queryId).toBe(a)
    await pause()
    const b = await frage('Wie kompostiere ich?')
    await updateQueryLogPartial(b, { status: 'ok', answer: 'Anders.' })
    expect((await findQueryByQuestionAndContext(suche))?.queryId).toBe(b)
    expect(await findQueryByQuestionAndContext({ ...suche, libraryId: 'lib-2' })).toBeNull()
    await updateQueryLogPartial(b, { cacheInvalidatedAt: new Date() })
    expect((await findQueryByQuestionAndContext(suche))?.queryId).toBe(a)
    await expect(findQueryByQuestionAndContext({ ...suche, cacheHash: '' })).rejects.toThrow('Leerer cacheHash')
  })

  it('zaehlt populaere Fragen ohne Themenuebersicht', async () => {
    await frage('Was ist Kompost?')
    await pause()
    await frage('was ist kompost')
    await frage('Wo?')
    await frage('Themen', { queryType: 'toc' })
    // Frage an ein einzelnes Dokument: zaehlt nicht (22.12.2026)
    await frage('Worum geht es hier?', { facetsSelected: { fileId: ['dok-1'] } })
    await insertQueryLog({ libraryId: 'lib-2', userEmail: ANNA, question: 'Wo?', mode: 'concise', documentCount: 3 } as Eingabe)
    expect(await listPopularQuestions({ libraryId: 'lib-1', tage: 1, limit: 5 })).toEqual([
      // Originaltext der juengsten Nennung (Liste kommt juengste zuerst)
      { question: 'was ist kompost', count: 2 }, { question: 'Wo?', count: 1 },
    ])
  })

  it('liefert Verbrauchszeilen beantworteter Eintraege mit den Verbrauchsfeldern', async () => {
    const a = await frage('Mit Prompt')
    await appendRetrievalStep(a, { indexName: 'i', stage: 'embed', level: 'question' })
    await appendRetrievalStep(a, { indexName: 'i', stage: 'cache_check', level: 'answer', cacheFound: true })
    await updateQueryLogPartial(a, {
      status: 'ok', answer: 'x', prompt: { provider: 'other', model: 'gpt', prompt: 'geheim' },
      tokenUsage: { promptTokens: 5, totalTokens: 9, cost: 0.1 },
    })
    await pause()
    const anonym = await insertQueryLog({ libraryId: 'lib-1', sessionId: 's-1', question: 'Ohne', mode: 'concise', documentCount: 3, status: 'ok' } as Eingabe)
    await frage('Offen')
    const von = new Date(Date.now() - 60_000)
    const { zeilen, abgeschnitten } = await listVerbrauchZeilen({ libraryId: 'lib-1', von, bis: new Date(Date.now() + 60_000) })
    expect(abgeschnitten).toBe(false)
    expect(zeilen).toHaveLength(2)
    const [ohne, mit] = zeilen
    expect(ohne).toEqual({ createdAt: expect.any(Date), sessionId: 's-1', retrieval: [], cacheParams: { queryType: 'question' } })
    expect(mit).toEqual({
      createdAt: expect.any(Date), userEmail: ANNA, tokenUsage: { totalTokens: 9, cost: 0.1 }, retrieval: [{}, { cacheFound: true }],
      prompt: { model: 'gpt' }, cacheParams: { llmModel: 'm', queryType: 'question' },
    })
    expect(anonym).toBeTruthy()
    expect((await listVerbrauchZeilen({ libraryId: 'lib-1', von: new Date(0), bis: von })).zeilen).toEqual([])
  })
})
