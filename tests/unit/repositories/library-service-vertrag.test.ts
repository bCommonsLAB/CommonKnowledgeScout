/**
 * Contract-Test `libraries` ueber `LibraryService` (Welle P2): Eine Library
 * wird angelegt, gelesen, geaendert, aufgelistet und geloescht — gegen MongoDB
 * (Attrappe) und PostgreSQL (PGlite, optional Server). Dazu die Faehigkeit
 * „geteilter Zugang“ und die Nein-Domaenen unter `postgres` (§11.2/§11.3).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))

import { LibraryService } from '@/lib/services/library-service'
import { FremdeLibraryFehler } from '@/lib/library-access/fremde-library-fehler'
import { geteilterZugang } from '@/lib/repositories/library-geteilter-zugang'
import { listMembers } from '@/lib/repositories/library-members-repo'
import { listAccessRequestsForLibrary } from '@/lib/repositories/library-access-repo'
import { attrappe } from '../db/mongo-attrappe'
import { ANDERE, BESITZER, TABELLEN, library } from './libraries-fixtures'
import { vertragsTreiber } from './vertrag-treiber'

const service = LibraryService.getInstance()

describe.each(vertragsTreiber(TABELLEN))('LibraryService mit libraries: $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  // Lokale Ordner legt auf der Web-Instanz nur der Betreiber an (speicherort-pruefen.ts).
  beforeEach(() => { vi.stubEnv('KS_ADMIN_EMAIL', `${BESITZER},${ANDERE}`); return treiber.leeren() })
  afterEach(() => vi.unstubAllEnvs())

  it('legt an, liest, aendert, listet und loescht eine Library', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    expect(await service.updateLibrary(BESITZER, library('lib-a'))).toBe(true)
    expect(await service.getUserLibraries(BESITZER)).toEqual([library('lib-a')])
    expect(await service.getLibrary(BESITZER, 'lib-a')).toEqual(library('lib-a'))
    expect(await service.isOwner(BESITZER, 'lib-a')).toBe(true)

    const geaendert = library('lib-a', { scanExcludeGlobs: ['tmp/**'] }, { label: 'Neu benannt' })
    expect(await service.updateLibrary(BESITZER, geaendert)).toBe(true)
    expect(await service.updateLibrary(BESITZER, library('lib-b'))).toBe(true)
    expect(await service.getUserLibraries(BESITZER)).toEqual([geaendert, library('lib-b')])
    expect(await service.getLibraryById('lib-b')).toEqual(library('lib-b'))
    expect(await service.findOwnerEmailForLibraryId('lib-b')).toBe(BESITZER)

    expect(await service.deleteLibrary(BESITZER, 'lib-a')).toBe(true)
    expect(await service.deleteLibrary(BESITZER, 'lib-a')).toBe(false)
    expect(await service.getUserLibraries(BESITZER)).toEqual([library('lib-b')])
    expect(await service.getLibrary(BESITZER, 'lib-a')).toBeNull()
  })

  it('schreibt eine Library nie in ein zweites Konto', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    await service.updateUserLibraries(BESITZER, [library('lib-a')], 'Owner')
    await expect(service.updateLibrary(ANDERE, library('lib-a', {}, { label: 'Kopie' }))).rejects.toThrow(FremdeLibraryFehler)
    expect(await service.getUserLibraries(ANDERE)).toEqual([])
    expect(await service.isOwner(ANDERE, 'lib-a')).toBe(false)
    expect(await service.getUserLibraries(BESITZER)).toEqual([library('lib-a')])
    // Neu anlegen und eigene in anderer Schreibweise der Adresse gehen weiter.
    expect(await service.updateLibrary(ANDERE, library('lib-neu'))).toBe(true)
    expect(await service.updateLibrary(BESITZER.toUpperCase(), library('lib-a', {}, { label: 'Neu' }))).toBe(true)
    expect((await service.getUserLibraries(BESITZER)).map((l) => l.label)).toEqual(['Neu'])
  })

  it('speichert Favoriten einer Library', async () => {
    await service.updateUserLibraries(BESITZER, [library('lib-a')], 'Owner')
    const favorit = { id: 'ordner-1', name: 'Projekte', addedAt: '2026-12-06T12:00:00.000Z' }
    expect(await service.updateLibraryFavorites(BESITZER, 'lib-a', [favorit])).toBe(true)
    expect(await service.getLibraryFavorites(BESITZER, 'lib-a')).toEqual([favorit])
  })

  it('gibt einer fremden Person ohne geteilten Zugang keine Library', async () => {
    await service.updateUserLibraries(BESITZER, [library('lib-a')], 'Owner')
    expect(await service.getLibrary(ANDERE, 'lib-a')).toBeNull()
    expect(await service.isOwner(ANDERE, 'lib-a')).toBe(false)
  })
})

describe('Faehigkeit geteilter Zugang: mongodb (Attrappe)', () => {
  afterAll(() => { vi.unstubAllEnvs() })

  it('Mitglieder geben Zugang zur Library eines anderen Kontos', async () => {
    vi.stubEnv('KS_DB_MODE', 'mongodb')
    attrappe.leeren()
    await service.updateUserLibraries(BESITZER, [library('lib-a')], 'Owner')
    const zugang = await geteilterZugang()
    expect(zugang.moeglich('lib-a')).toBe(true)
    await attrappe.sammlung('library_members').insertOne({ libraryId: 'lib-a', userEmail: ANDERE, status: 'active' })
    expect(await service.getLibrary(ANDERE, 'lib-a')).toEqual(library('lib-a'))
  })
})

const nurSql = vertragsTreiber(TABELLEN).filter((t) => !t.name.startsWith('mongodb'))

describe.each(nurSql)('Faehigkeit geteilter Zugang: $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())

  it('kein geteilter Zugang; die Pruefung selbst meldet einen Fehler', async () => {
    const zugang = await geteilterZugang()
    expect(zugang.moeglich('lib-a')).toBe(false)
    await expect(zugang.hatZugang('lib-a', ANDERE)).rejects.toThrow(/keine SQL-Umsetzung/)
  })

  it('Mitglieder und Zugriffsanfragen sind nicht erreichbar (Fehler, kein leeres Ergebnis)', async () => {
    await expect(listMembers('lib-a')).rejects.toThrow(/library_members hat keine SQL-Umsetzung/)
    await expect(listAccessRequestsForLibrary('lib-a')).rejects.toThrow(/library_access_requests hat keine SQL-Umsetzung/)
  })
})
