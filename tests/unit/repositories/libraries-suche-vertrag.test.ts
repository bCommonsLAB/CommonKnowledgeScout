/**
 * Contract-Test `libraries`, Abfragen ueber alle Konten (Welle P2): dieselben
 * Faelle ueber die Fassade `libraries-suche-repo`, gegen MongoDB (Attrappe) und
 * PostgreSQL (PGlite, optional Server). Siehe `vertrag-treiber.ts`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))

import { insertUserEntry } from '@/lib/repositories/libraries-repo'
import {
  findAllPublicLibraries, findLibraryById, findLibraryByPublishingSlug, findPublicLibraryById,
  findPublicLibraryBySlug, findSlugOccupancy, isPublicSlugTaken,
} from '@/lib/repositories/libraries-suche-repo'
import { ANDERE, BESITZER, TABELLEN, library, oeffentlich, zeit } from './libraries-fixtures'
import { vertragsTreiber } from './vertrag-treiber'

const START = oeffentlich('lib-start', { isPublic: true, slugName: 'start', showOnHomepage: true })
const OHNE_FLAG = oeffentlich('lib-ohne-flag', { isPublic: true, slugName: 'ohne-flag' })
const VERSTECKT = oeffentlich('lib-versteckt', { isPublic: true, slugName: 'versteckt', showOnHomepage: false })
const OHNE_SLUG = oeffentlich('lib-ohne-slug', { isPublic: true, slugName: '' })
const SLUG_NULL = oeffentlich('lib-slug-null', { isPublic: true, slugName: null })
const PRIVAT = oeffentlich('lib-privat', { isPublic: false, slugName: 'privat' }, { slug: 'adresse-privat', frueher: ['alt-1', 'alt-2'] })
const GEHEIM = library('lib-geheim')

async function bestand(): Promise<void> {
  await insertUserEntry({ email: BESITZER, name: 'Owner', libraries: [START, VERSTECKT, PRIVAT, GEHEIM], lastUpdated: zeit(1) })
  // Dieselbe Library in einem zweiten Konto (Altbestand): je ID nur einmal.
  await insertUserEntry({ email: ANDERE, name: 'Andere', libraries: [OHNE_FLAG, OHNE_SLUG, SLUG_NULL, START], lastUpdated: zeit(1) })
}

const ids = (libs: Array<{ id: string }>) => libs.map((l) => l.id).sort()

describe.each(vertragsTreiber(TABELLEN))('libraries (Suche): $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(async () => { await treiber.leeren(); await bestand() })

  it('listet oeffentliche Libraries mit Slug fuer die Startseite, je ID einmal', async () => {
    const libs = await findAllPublicLibraries()
    expect(ids(libs)).toEqual(['lib-ohne-flag', 'lib-start'])
    expect(libs.find((l) => l.id === 'lib-start')).toEqual(START)
  })

  it('findet eine Library ueber alle Konten nach ID', async () => {
    expect(await findLibraryById('lib-geheim')).toEqual(GEHEIM)
    expect(await findLibraryById('lib-ohne-flag')).toEqual(OHNE_FLAG)
    expect(await findLibraryById('lib-fehlt')).toBeNull()
  })

  it('findet oeffentliche Libraries nach ID und Slug, private nicht', async () => {
    expect(await findPublicLibraryById('lib-versteckt')).toEqual(VERSTECKT)
    expect(await findPublicLibraryById('lib-privat')).toBeNull()
    expect(await findPublicLibraryBySlug('ohne-flag')).toEqual(OHNE_FLAG)
    expect(await findPublicLibraryBySlug('privat')).toBeNull()
    expect(await findPublicLibraryBySlug('fehlt')).toBeNull()
  })

  it('findet nach Veroeffentlichungs-Slug auch private Libraries', async () => {
    expect(await findLibraryByPublishingSlug('privat')).toEqual(PRIVAT)
    expect(await findLibraryByPublishingSlug('adresse-privat')).toBeNull()
  })

  it('meldet, wer einen Slug traegt: Adresse, fruehere Adresse oder Veroeffentlichung', async () => {
    const label = { id: 'lib-privat', label: 'Library lib-privat' }
    expect(await findSlugOccupancy('adresse-privat')).toEqual([label])
    expect(await findSlugOccupancy('alt-2')).toEqual([label])
    expect(await findSlugOccupancy('privat')).toEqual([label])
    expect(await findSlugOccupancy('start')).toEqual([
      { id: 'lib-start', label: 'Library lib-start' },
      { id: 'lib-start', label: 'Library lib-start' },
    ])
    expect(await findSlugOccupancy('frei')).toEqual([])
  })

  it('prueft, ob eine oeffentliche Library den Slug schon traegt', async () => {
    expect(await isPublicSlugTaken('versteckt')).toBe(true)
    expect(await isPublicSlugTaken('versteckt', 'lib-versteckt')).toBe(false)
    expect(await isPublicSlugTaken('versteckt', 'lib-start')).toBe(true)
    expect(await isPublicSlugTaken('privat')).toBe(false)
    expect(await isPublicSlugTaken('frei')).toBe(false)
  })
})
