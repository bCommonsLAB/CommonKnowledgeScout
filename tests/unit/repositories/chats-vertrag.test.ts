/**
 * Contract-Test `chats` und `user_story_perspektiven` (Welle P3): dieselben
 * Faelle ueber die Fassaden `db/chats-repo` und `user-story-perspektive-repo`,
 * gegen MongoDB (Attrappe) und PostgreSQL (PGlite, optional Server).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))
import '../db/mongo-attrappe-p3'

import { chatsSpeicher, createChat, deleteChat, getChatById, listChats, touchChat, updateChatTitle } from '@/lib/db/chats-repo'
import { getProfilPerspektive, setProfilPerspektive } from '@/lib/repositories/user-story-perspektive-repo'
import type { ProfilPerspektiveDto } from '@ks/contracts'
import { vertragsTreiber } from './vertrag-treiber'

const ANNA = 'anna@example.org'
const pause = () => new Promise((r) => setTimeout(r, 5))

describe.each(vertragsTreiber(['chats', 'user_story_perspektiven']))('chats und Perspektiven: $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(() => treiber.leeren())

  it('entfernt Titel nur der genannten Chats dieser Library; der Chat und sein Stand bleiben', async () => {
    const a = await createChat('lib-1', ANNA, 'Privater Titel')
    const b = await createChat('lib-1', 'sitzung-1', 'Bleibt')
    const fremd = await createChat('lib-2', ANNA, 'Fremd')
    const leer = await createChat('lib-1', ANNA, 'Neuer Chat')
    const s = await chatsSpeicher('lib-1')
    const vorher = await getChatById('lib-1', a, ANNA)
    expect(await s.anzahlMitTitel('lib-1', [a, fremd, leer])).toBe(1)
    expect(await s.titelEntfernen('lib-1', [a, fremd, leer])).toBe(1)
    expect(await getChatById('lib-1', a, ANNA)).toEqual({ ...vorher, title: 'Titel entfernt' })
    expect((await getChatById('lib-1', b, 'sitzung-1'))?.title).toBe('Bleibt')
    expect((await getChatById('lib-2', fremd, ANNA))?.title).toBe('Fremd')
    expect(await s.anzahlMitTitel('lib-1', [a])).toBe(0)
  })

  it('legt Chats fuer Person und anonyme Sitzung an und listet je Library, juengste zuerst', async () => {
    const a = await createChat('lib-1', ANNA, 'x'.repeat(80))
    await pause()
    const b = await createChat('lib-1', ANNA, 'Zweiter')
    const anonym = await createChat('lib-1', 'sitzung-1', 'Anonym')
    await createChat('lib-2', ANNA, 'Andere Library')
    const liste = await listChats('lib-1', ANNA)
    expect(liste.map((c) => c.chatId)).toEqual([b, a])
    expect(liste[1]).toEqual({
      chatId: a, libraryId: 'lib-1', userEmail: ANNA, title: 'x'.repeat(60), createdAt: expect.any(Date), updatedAt: liste[1].createdAt,
    })
    expect(await listChats('lib-1', ANNA, 1)).toHaveLength(1)
    expect(await getChatById('lib-1', anonym, 'sitzung-1')).toEqual({
      chatId: anonym, libraryId: 'lib-1', sessionId: 'sitzung-1', title: 'Anonym', createdAt: expect.any(Date), updatedAt: expect.any(Date),
    })
    expect(await getChatById('lib-1', anonym, ANNA)).toBeNull()
    expect(await getChatById('lib-1', a, 'sitzung-1')).toBeNull()
  })

  it('aendert Titel und Zeitstempel und loescht nur eigene Chats', async () => {
    const a = await createChat('lib-1', ANNA, 'Alt')
    const vorher = (await getChatById('lib-1', a, ANNA))!.updatedAt
    await pause()
    await updateChatTitle('lib-1', a, 'Neu')
    const umbenannt = (await getChatById('lib-1', a, ANNA))!
    expect(umbenannt.title).toBe('Neu')
    expect(umbenannt.updatedAt.getTime()).toBeGreaterThan(vorher.getTime())
    await pause()
    await touchChat('lib-1', a)
    expect((await getChatById('lib-1', a, ANNA))!.updatedAt.getTime()).toBeGreaterThan(umbenannt.updatedAt.getTime())

    expect(await deleteChat('lib-1', a, 'bernd@example.org')).toBe(false)
    expect(await deleteChat('lib-1', a, ANNA)).toBe(true)
    expect(await deleteChat('lib-1', a, ANNA)).toBe(false)
    expect(await listChats('lib-1', ANNA)).toEqual([])
  })

  it('legt die Perspektive je Person ab und ersetzt sie', async () => {
    const erste: ProfilPerspektiveDto = { targetLanguage: 'de', character: ['ecology'], accessPerspective: ['undefined'], socialContext: 'youth', llmModel: 'm1' } as ProfilPerspektiveDto
    expect(await getProfilPerspektive(ANNA)).toBeNull()
    await setProfilPerspektive('Anna@Example.org', erste)
    expect(await getProfilPerspektive(ANNA)).toEqual(erste)
    const zweite = { ...erste, llmModel: 'm2', character: [] } as ProfilPerspektiveDto
    await setProfilPerspektive(ANNA, zweite)
    expect(await getProfilPerspektive(' anna@example.org ')).toEqual(zweite)
    await expect(getProfilPerspektive('')).rejects.toThrow(/userEmail/)
  })
})
