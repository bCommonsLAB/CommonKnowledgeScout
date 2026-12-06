/**
 * Contract-Test `libraries`, Konto-Zugriffe (Welle P2): dieselben Faelle ueber
 * die Fassade `libraries-repo`, gegen MongoDB (Attrappe) und PostgreSQL
 * (PGlite, optional Server). Siehe `vertrag-treiber.ts`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))

import {
  findOwnerEmailByLibraryId, findUserEntriesByEmail, findUserEntryByEmail, insertUserEntry,
  setLibraryFavorites, updateUserEntry,
} from '@/lib/repositories/libraries-repo'
import { ANDERE, BESITZER, TABELLEN, library, zeit } from './libraries-fixtures'
import { vertragsTreiber } from './vertrag-treiber'

const FAVORIT = { id: 'ordner-1', name: 'Projekte', path: ['root', 'Projekte'], addedAt: '2026-12-06T12:00:00.000Z' }

describe.each(vertragsTreiber(TABELLEN))('libraries (Konten): $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(() => treiber.leeren())

  it('legt ein Konto an und liest es unveraendert zurueck, Reihenfolge der Libraries bleibt', async () => {
    const konto = { email: BESITZER, name: 'Owner', libraries: [library('lib-b'), library('lib-a')], lastUpdated: zeit(1) }
    expect(await insertUserEntry(structuredClone(konto))).toBe(true)
    expect(await findUserEntriesByEmail(BESITZER)).toEqual([konto])
    expect(await findUserEntryByEmail(BESITZER)).toEqual(konto)
  })

  it('findet alte Konten ohne Ruecksicht auf Gross-/Kleinschreibung, exakt hat Vorrang', async () => {
    await insertUserEntry({ email: 'Alt@Example.org', name: 'Alt', libraries: [library('lib-alt')], lastUpdated: zeit(1) })
    expect((await findUserEntriesByEmail('alt@example.org')).map((k) => k.email)).toEqual(['Alt@Example.org'])
    expect((await findUserEntryByEmail('alt@example.org'))?.email).toBe('Alt@Example.org')
    await insertUserEntry({ email: 'alt@example.org', name: 'Neu', libraries: [], lastUpdated: zeit(2) })
    expect((await findUserEntriesByEmail('alt@example.org')).map((k) => k.name)).toEqual(['Neu'])
  })

  it('liefert fuer unbekannte E-Mails nichts', async () => {
    await insertUserEntry({ email: BESITZER, name: 'Owner', libraries: [library('lib-a')], lastUpdated: zeit(1) })
    expect(await findUserEntriesByEmail(ANDERE)).toEqual([])
    expect(await findUserEntryByEmail(ANDERE)).toBeNull()
  })

  it('ersetzt Libraries, Namen und Zeitstempel eines Kontos', async () => {
    await insertUserEntry({ email: BESITZER, name: 'Owner', libraries: [library('lib-a'), library('lib-b')], lastUpdated: zeit(1) })
    await insertUserEntry({ email: ANDERE, name: 'Andere', libraries: [library('lib-x')], lastUpdated: zeit(1) })
    const neu = [library('lib-c'), library('lib-a', { scanExcludeGlobs: [] }, { label: 'Umbenannt' })]
    expect(await updateUserEntry(BESITZER, { libraries: neu, name: 'Owner Neu', lastUpdated: zeit(5) })).toBe(true)
    expect(await findUserEntryByEmail(BESITZER)).toEqual({ email: BESITZER, name: 'Owner Neu', libraries: neu, lastUpdated: zeit(5) })
    expect((await findUserEntryByEmail(ANDERE))?.libraries.map((l) => l.id)).toEqual(['lib-x'])

    expect(await updateUserEntry(BESITZER, { libraries: [], name: 'Owner Neu', lastUpdated: zeit(6) })).toBe(true)
    expect((await findUserEntryByEmail(BESITZER))?.libraries).toEqual([])
  })

  it('aendert ohne passendes Konto nichts (wie acknowledged in MongoDB)', async () => {
    expect(await updateUserEntry(BESITZER, { libraries: [library('lib-a')], name: 'x', lastUpdated: zeit(1) })).toBe(true)
    expect(await findUserEntryByEmail(BESITZER)).toBeNull()
    expect(await findOwnerEmailByLibraryId('lib-a')).toBeNull()
  })

  it('setzt Favoriten nur an der genannten Library des Kontos', async () => {
    await insertUserEntry({ email: BESITZER, name: 'Owner', libraries: [library('lib-a'), library('lib-b')], lastUpdated: zeit(1) })
    expect(await setLibraryFavorites(BESITZER, 'lib-b', [FAVORIT])).toBe(true)
    const konto = await findUserEntryByEmail(BESITZER)
    expect(konto?.libraries[1]).toEqual({ ...library('lib-b'), favorites: [FAVORIT] })
    expect(konto?.libraries[0]).toEqual(library('lib-a'))
    expect(konto!.lastUpdated.getTime()).toBeGreaterThan(zeit(1).getTime())

    expect(await setLibraryFavorites(BESITZER, 'lib-b', [])).toBe(true)
    expect((await findUserEntryByEmail(BESITZER))?.libraries[1].favorites).toEqual([])
  })

  it('setzt keine Favoriten bei fremder Library oder abweichender Schreibweise der E-Mail', async () => {
    await insertUserEntry({ email: BESITZER, name: 'Owner', libraries: [library('lib-a')], lastUpdated: zeit(1) })
    expect(await setLibraryFavorites(BESITZER, 'lib-fehlt', [FAVORIT])).toBe(false)
    expect(await setLibraryFavorites('Owner@Example.org', 'lib-a', [FAVORIT])).toBe(false)
    expect((await findUserEntryByEmail(BESITZER))?.libraries[0].favorites).toBeUndefined()
  })

  it('findet den Besitzer einer Library ueber alle Konten', async () => {
    await insertUserEntry({ email: BESITZER, name: 'Owner', libraries: [library('lib-a')], lastUpdated: zeit(1) })
    await insertUserEntry({ email: ANDERE, name: 'Andere', libraries: [library('lib-x'), library('lib-y')], lastUpdated: zeit(1) })
    expect(await findOwnerEmailByLibraryId('lib-y')).toBe(ANDERE)
    expect(await findOwnerEmailByLibraryId('lib-a')).toBe(BESITZER)
    expect(await findOwnerEmailByLibraryId('lib-fehlt')).toBeNull()
  })
})
