/**
 * Contract-Test `queries`, Verwaltungssicht (Welle P3): Gruppen je Cache-Hash,
 * gueltige Antworten zaehlen, verwerfen, Eintrag ohne Erstellerdaten — ueber
 * `db/queries-verwaltung`, gegen MongoDB (Attrappe) und PostgreSQL (PGlite).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))
vi.mock('@/lib/chat/loader', () => ({ loadLibraryChatContext: async () => null }))
import '../db/mongo-attrappe-p3'

import { insertQueryLog, updateQueryLogPartial } from '@/lib/db/queries-repo'
import { leseEintragFuerVerwaltung, listeFragenLogGruppen, verwerfeAntworten, zaehleGueltigeAntworten } from '@/lib/db/queries-verwaltung'
import type { QueryLog } from '@/types/query-log'
import { vertragsTreiber } from './vertrag-treiber'

/** `documentCount` reicht die Stream-Route am Typ vorbei durch (siehe insertQueryLog). */
type Eingabe = Parameters<typeof insertQueryLog>[0]

const pause = () => new Promise((r) => setTimeout(r, 5))

async function beantwortet(question: string, felder: Partial<QueryLog> = { answer: 'Ja.' }, libraryId = 'lib-1'): Promise<string> {
  const id = await insertQueryLog({ libraryId, userEmail: 'anna@example.org', sessionId: 's-1', question, mode: 'concise', documentCount: 3 } as Eingabe)
  await updateQueryLogPartial(id, { status: 'ok', ...felder })
  await pause()
  return id
}

const ZWEI_QUELLEN = [{ number: 1 }, { number: 2 }] as unknown as QueryLog['references']

describe.each(vertragsTreiber(['queries']))('queries Verwaltung: $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(() => treiber.leeren())

  it('zeigt je Hash den juengsten Eintrag mit Zaehler, nur mit Antwort, filtert nach Suche', async () => {
    const a1 = await beantwortet('Erste Frage')
    const a2 = await beantwortet('Erste Frage', { answer: 'Ja.', shortTitle: 'Kurz', references: ZWEI_QUELLEN })
    const toc = await beantwortet('Themen', { storyTopicsData: { title: 'T' } as unknown as QueryLog['storyTopicsData'] })
    await beantwortet('Ohne Antwort', { answer: '' })
    await beantwortet('Andere Library', { answer: 'Ja.' }, 'lib-2')
    const gruppen = await listeFragenLogGruppen({ libraryId: 'lib-1' })
    expect(gruppen.map((g) => [g.queryId, g.anzahlEintraege])).toEqual([[toc, 1], [a2, 2]])
    expect(gruppen[1]).toEqual({
      queryId: a2, question: 'Erste Frage', shortTitle: 'Kurz', createdAt: expect.any(Date), status: 'ok',
      cacheHash: expect.stringMatching(/^[0-9a-f]{64}$/), cacheParams: expect.objectContaining({ question: 'Erste Frage' }),
      cacheInvalidatedAt: null, anzahlQuellen: 2, anzahlEintraege: 2,
    })
    expect(gruppen[0]).toMatchObject({ shortTitle: null, anzahlQuellen: 0 })
    expect((await listeFragenLogGruppen({ libraryId: 'lib-1', suche: ' erste ' })).map((g) => g.queryId)).toEqual([a2])
    expect(await listeFragenLogGruppen({ libraryId: 'lib-1', suche: '(.*' })).toEqual([])
    expect(await zaehleGueltigeAntworten('lib-1')).toBe(2)
    expect(a1).not.toBe(a2)
  })

  it('verwirft eine ganze Hash-Gruppe ueber eine Kennung, dann alle; nie geloescht', async () => {
    const a1 = await beantwortet('Erste Frage')
    const a2 = await beantwortet('Erste Frage')
    const b = await beantwortet('Zweite Frage')
    await expect(verwerfeAntworten({ libraryId: 'lib-1', queryIds: ['  '] })).rejects.toThrow('queryIds')
    expect(await verwerfeAntworten({ libraryId: 'lib-1', queryIds: ['gibt-es-nicht'] })).toEqual({ verworfen: 0, gefunden: 0, zeitpunkt: expect.any(Date) })
    expect(await verwerfeAntworten({ libraryId: 'lib-1', queryIds: [a1] })).toEqual({ verworfen: 2, gefunden: 1, zeitpunkt: expect.any(Date) })
    expect(await zaehleGueltigeAntworten('lib-1')).toBe(1)
    const nurTreffer = await listeFragenLogGruppen({ libraryId: 'lib-1', nurTreffer: true })
    expect(nurTreffer.map((g) => g.queryId)).toEqual([b])
    const alle = await listeFragenLogGruppen({ libraryId: 'lib-1' })
    expect(alle.find((g) => g.queryId === a2)?.cacheInvalidatedAt).toEqual(expect.any(Date))
    expect(await verwerfeAntworten({ libraryId: 'lib-1', alle: true })).toEqual({ verworfen: 1, zeitpunkt: expect.any(Date) })
    expect(await zaehleGueltigeAntworten('lib-1')).toBe(0)
    expect(await listeFragenLogGruppen({ libraryId: 'lib-1' })).toHaveLength(2)
  })

  it('liest einen Eintrag ohne Erstellerdaten', async () => {
    const id = await beantwortet('Wer fragt?')
    const eintrag = (await leseEintragFuerVerwaltung('lib-1', id))!
    expect(eintrag).toMatchObject({ queryId: id, question: 'Wer fragt?', answer: 'Ja.' })
    expect(eintrag).not.toHaveProperty('userEmail')
    expect(eintrag).not.toHaveProperty('sessionId')
    expect(eintrag).not.toHaveProperty('_id')
    expect(await leseEintragFuerVerwaltung('lib-2', id)).toBeNull()
  })
})
