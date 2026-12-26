/**
 * Contract-Test: Antworten zu einer Quelle finden und entfernen, Verbrauch
 * bleibt (shadow-twin-contracts §10) — gegen MongoDB (Attrappe) und PGlite.
 * Dazu Kommentare und Sterne je Quelle.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))
vi.mock('@/lib/chat/loader', () => ({ loadLibraryChatContext: async () => null }))
import '../db/mongo-attrappe-p3'

import { fragenSpeicher } from '@/lib/db/queries-repo'
import { folgeFragen, fragenMitQuellen } from '@/lib/repositories/queries-quellen'
import { createComment, kommentare, softDeleteComment } from '@/lib/repositories/source-comments-repo'
import { setState, sterneSpeicher } from '@/lib/repositories/source-user-states-repo'
import type { QueryLog } from '@/types/query-log'
import { vertragsTreiber } from './vertrag-treiber'

const ZEIT = new Date('2026-12-01T10:00:00Z')
const log = (queryId: string, felder: Record<string, unknown> = {}, libraryId = 'lib-1') => ({
  queryId, libraryId, userEmail: 'anna@example.org', chatId: 'c1', question: `Frage ${queryId}`, answer: `Antwort ${queryId}`, mode: 'concise',
  cacheHash: `h-${queryId}`, status: 'ok', createdAt: ZEIT, ...felder,
}) as unknown as QueryLog

const treffer = async (ids: string[], libraryId = 'lib-1') => fragenMitQuellen(await (await fragenSpeicher()).bezuege(libraryId), ids).sort()

describe.each(vertragsTreiber(['queries', 'source_comments', 'source_user_states']))('Antworten zu Quellen: $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(() => treiber.leeren())

  it('findet Belege, Treffer, Prompt-Quellen, Dokument-Fragen und Antworten aus dem Speicher; keine aehnlichen Kennungen', async () => {
    const s = await fragenSpeicher()
    await s.anlegen(log('beleg', { references: [{ number: 1, fileId: 'q1' }] }))
    await s.anlegen(log('quelle', { sources: [{ id: 'q1-12' }] }))
    await s.anlegen(log('kapitel', { retrieval: [{ stage: 'x', results: [{ id: 'q1-chap-a b', metadata: {} }] }] }))
    await s.anlegen(log('dokument', { cacheParams: { facetsSelected: { fileId: ['q1'] } } }))
    await s.anlegen(log('kopie', { retrieval: [{ stage: 'cache', cacheFound: true, cachedQueryId: 'beleg' }] }))
    await s.anlegen(log('kopie2', { retrieval: [{ stage: 'cache', cachedQueryId: 'kopie' }] }))
    await s.anlegen(log('fremd', { references: [{ number: 1, fileId: 'q10' }], sources: [{ id: 'q1x-1' }, { id: 'q1-anhang-1' }] }))
    expect(await treffer(['q1'])).toEqual(['beleg', 'dokument', 'kapitel', 'kopie', 'kopie2', 'quelle'])
    expect(await treffer(['q1'], 'lib-2')).toEqual([])
  })

  it('Folgeantworten: nur nach dem Treffer im selben Chat, auch ueber den Antwort-Speicher; nie ohne Chat', async () => {
    const s = await fragenSpeicher()
    const um = (minute: number) => new Date(ZEIT.getTime() + minute * 60_000)
    await s.anlegen(log('davor', { createdAt: um(-1) }))
    await s.anlegen(log('treffer', { references: [{ number: 1, fileId: 'q1' }] }))
    await s.anlegen(log('danach', { createdAt: um(1) }))
    await s.anlegen(log('kopie', { chatId: 'c2', createdAt: um(2), retrieval: [{ stage: 'cache', cachedQueryId: 'danach' }] }))
    await s.anlegen(log('nach-kopie', { chatId: 'c2', createdAt: um(3) }))
    await s.anlegen(log('anderer-chat', { chatId: 'c3', createdAt: um(3) }))
    await s.anlegen(log('ohne-chat', { chatId: undefined, createdAt: um(3) }))
    const bezuege = await s.bezuege('lib-1')
    expect(folgeFragen(bezuege, fragenMitQuellen(bezuege, ['q1'])).sort()).toEqual(['danach', 'kopie', 'nach-kopie'])
    expect(folgeFragen(bezuege, [])).toEqual([])
  })

  it('entfernt den ganzen Eintrag, der Verbrauch bleibt gleich; andere Libraries und Fragen bleiben', async () => {
    const s = await fragenSpeicher()
    const verbrauch = { tokenUsage: { promptTokens: 5, totalTokens: 1200, cost: 0.02 }, prompt: { model: 'm', prompt: 'geheimer Text' }, queryType: 'question', cacheParams: { llmModel: 'm', queryType: 'question', facetsSelected: { fileId: 'q1' } } }
    await s.anlegen(log('weg', { ...verbrauch, references: [{ number: 1, fileId: 'q1' }], retrieval: [{ stage: 'cache', cacheFound: false, results: [{ id: 'q1-1' }] }] }))
    await s.anlegen(log('kaputt', { status: 'error', references: [{ fileId: 'q1' }] }))
    await s.anlegen(log('bleibt'))
    await s.anlegen(log('andere', { references: [{ fileId: 'q1' }] }, 'lib-2'))
    const zeilen = () => s.verbrauchZeilen('lib-1', new Date('2026-12-01'), new Date('2026-12-02'), 10)
    const vorher = (await zeilen()).map((z) => JSON.stringify(z, Object.keys(z).sort())).sort()

    expect(await s.entfernenBisAufVerbrauch('lib-1', ['weg', 'kaputt', 'andere'])).toBe(2)
    expect((await zeilen()).map((z) => JSON.stringify(z, Object.keys(z).sort())).sort()).toEqual(vorher)
    expect((await zeilen()).find((z) => z.tokenUsage?.totalTokens === 1200)).toMatchObject({ userEmail: 'anna@example.org', retrieval: [{ cacheFound: false }] })
    expect(await s.lesen('lib-1', 'weg')).toBeNull()
    expect(await s.eintragOhneErsteller('lib-1', 'weg')).toBeNull()
    expect(await s.cacheTreffer('h-weg', 'lib-1')).toBeNull()
    expect((await s.juengste({ userEmail: 'anna@example.org' }, { libraryId: 'lib-1' }, 10)).map((l) => l.queryId)).toEqual(['bleibt'])
    expect((await s.gruppen({ libraryId: 'lib-1' }, 10)).map((g) => g.queryId)).toEqual(['bleibt'])
    expect((await s.lesen('lib-2', 'andere'))?.answer).toBe('Antwort andere')
    // Eine noch laufende Antwort schreibt nichts mehr zurueck.
    await s.teilweiseAendern('weg', { answer: 'spaet' })
    expect(await s.gueltigeAntworten('lib-1')).toBe(1)
    expect(JSON.stringify(await s.fragenSeit('lib-1', new Date(0), 10))).not.toMatch(/Frage weg/)
  })

  it('Kommentare (auch als geloescht markierte) und Sterne: nur diese Quelle, nur diese Library', async () => {
    const k = await kommentare()
    const erster = await createComment('lib-1', 'q1', 'anna@example.org', 'eins')
    await createComment('lib-1', 'q1', 'ben@example.org', 'zwei')
    await createComment('lib-1', 'q2', 'ben@example.org', 'bleibt')
    await createComment('lib-2', 'q1', 'ben@example.org', 'bleibt')
    await softDeleteComment('lib-1', erster.id, 'anna@example.org', false)
    expect(await k.anzahlZuQuellen('lib-1', ['q1'])).toBe(2)
    expect(await k.loescheZuQuellen('lib-1', ['q1'])).toBe(2)
    expect([await k.anzahlZuQuellen('lib-1', ['q1', 'q2']), await k.anzahlZuQuellen('lib-2', ['q1'])]).toEqual([1, 1])

    const st = await sterneSpeicher('lib-1')
    await setState('lib-1', 'q1', 'anna@example.org', 'favorite')
    await setState('lib-2', 'q1', 'anna@example.org', 'favorite')
    expect(await st.loescheZuQuellen('lib-1', ['q1'])).toBe(1)
    expect([await st.anzahlZuQuellen('lib-1', ['q1']), await st.anzahlZuQuellen('lib-2', ['q1'])]).toEqual([0, 1])
  })
})
