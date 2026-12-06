/**
 * Contract-Test `source_user_states` (Sterne, Welle P3): dieselben Faelle ueber
 * die Fassade `source-user-states-repo`, gegen MongoDB (Attrappe) und
 * PostgreSQL (PGlite, optional Server). Siehe `vertrag-treiber.ts`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))
import '../db/mongo-attrappe-p3'

import {
  fileIdsMitMindestSternen, getAggregatedFavorites, getOwnStates, listFavoriteFileIdsForUser, setState,
} from '@/lib/repositories/source-user-states-repo'
import { vertragsTreiber } from './vertrag-treiber'

const ANNA = 'anna@example.org'
const BERND = 'bernd@example.org'

describe.each(vertragsTreiber(['source_user_states']))('source_user_states: $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(() => treiber.leeren())

  it('setzt, aendert und loescht eigene Zustaende; E-Mail wird normalisiert', async () => {
    expect(await setState('lib-1', 'f1', 'Anna@Example.org', 'favorite')).toEqual({ state: 'favorite' })
    await setState('lib-1', 'f2', ANNA, 'not_important')
    await setState('lib-1', 'f3', ANNA, 'favorite')
    await setState('lib-2', 'f9', ANNA, 'favorite')
    const eigene = await getOwnStates('lib-1', ANNA)
    expect(eigene.favorites.sort()).toEqual(['f1', 'f3'])
    expect(eigene.notImportant).toEqual(['f2'])

    await setState('lib-1', 'f1', ANNA, 'not_important')
    expect(await setState('lib-1', 'f3', ANNA, null)).toEqual({ state: null })
    expect(await getOwnStates('lib-1', ANNA)).toEqual({ favorites: [], notImportant: expect.arrayContaining(['f1', 'f2']) })
    expect(await listFavoriteFileIdsForUser('lib-2', ANNA)).toEqual(['f9'])
    expect(await getOwnStates('lib-1', BERND)).toEqual({ favorites: [], notImportant: [] })
  })

  it('zaehlt Sterne je Quelle mit Namen; alter Eintrag ohne Namen nimmt den E-Mail-Anfang', async () => {
    await setState('lib-1', 'f1', BERND, 'favorite', { userDisplayName: 'Bernd B' })
    await setState('lib-1', 'f1', ANNA, 'favorite', { userDisplayName: ' Anna A ' })
    await setState('lib-1', 'f2', 'carla@example.org', 'favorite')
    await setState('lib-1', 'f2', ANNA, 'not_important')
    await setState('lib-2', 'f1', BERND, 'favorite')
    const { counts, voters } = await getAggregatedFavorites('lib-1', ['f1', 'f2', 'f3', 'f1', ''])
    expect(counts).toEqual({ f1: 2, f2: 1 })
    expect(voters).toEqual({
      f1: [{ email: ANNA, name: 'Anna A' }, { email: BERND, name: 'Bernd B' }],
      f2: [{ email: 'carla@example.org', name: 'carla' }],
    })
    expect(await getAggregatedFavorites('lib-1', [])).toEqual({ counts: {}, voters: {} })
  })

  it('zieht den Anzeigenamen an allen Eintraegen der Person nach, auch beim Loeschen', async () => {
    await setState('lib-1', 'f1', ANNA, 'favorite', { userDisplayName: 'Alt' })
    await setState('lib-1', 'f2', ANNA, 'favorite')
    await setState('lib-1', 'f3', ANNA, null, { userDisplayName: 'Neu' })
    const { voters } = await getAggregatedFavorites('lib-1', ['f1', 'f2'])
    expect(voters.f1).toEqual([{ email: ANNA, name: 'Neu' }])
    expect(voters.f2).toEqual([{ email: ANNA, name: 'Neu' }])
  })

  it('liefert Quellen mit mindestens k Sternen und prueft k', async () => {
    await setState('lib-1', 'f1', ANNA, 'favorite')
    await setState('lib-1', 'f1', BERND, 'favorite')
    await setState('lib-1', 'f2', ANNA, 'favorite')
    await setState('lib-1', 'f3', ANNA, 'not_important')
    await setState('lib-2', 'f2', BERND, 'favorite')
    expect((await fileIdsMitMindestSternen('lib-1', 1)).sort()).toEqual(['f1', 'f2'])
    expect(await fileIdsMitMindestSternen('lib-1', 2)).toEqual(['f1'])
    expect(await fileIdsMitMindestSternen('lib-1', 3)).toEqual([])
    await expect(fileIdsMitMindestSternen('lib-1', 0)).rejects.toThrow(/k muss/)
  })

  it('wirft bei fehlenden Pflichtangaben', async () => {
    await expect(setState('', 'f1', ANNA, 'favorite')).rejects.toThrow(/libraryId/)
    await expect(setState('lib-1', 'f1', '', 'favorite')).rejects.toThrow(/userEmail/)
    await expect(getOwnStates('lib-1', '')).rejects.toThrow(/userEmail/)
  })
})
