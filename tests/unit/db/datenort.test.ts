/**
 * Datenort je Library und Wahl der Umsetzung je Library (Welle O4, H0).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db/postgres', () => ({ getDatenbank: async () => ({ db: 'pglite-db' }) }))

import {
  datenortDerLibrary, libraryHatMehrereNutzer, merkeVerbundeneLibraries, parseDatenort, vergissVerbundeneLibraries,
} from '@/lib/db/datenort'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import { faehigkeitenDerLibrary } from '@/lib/auth/capabilities'

const WEB = 'https://web.example.org'

afterEach(() => {
  vergissVerbundeneLibraries()
  vi.unstubAllEnvs()
})

describe('parseDatenort', () => {
  it('kennt genau zwei Arten; fehlend oder unbekannt ist ein Fehler', () => {
    expect(parseDatenort({ art: 'eigene-datenbank' })).toEqual({ art: 'eigene-datenbank' })
    expect(parseDatenort({ art: 'web-instanz', adresse: WEB })).toEqual({ art: 'web-instanz', adresse: WEB })
    expect(() => parseDatenort(undefined)).toThrow(/fehlt/)
    expect(() => parseDatenort({})).toThrow(/Unbekannter Datenort/)
    expect(() => parseDatenort({ art: 'lokal' })).toThrow(/Unbekannter Datenort/)
    expect(() => parseDatenort({ art: 'web-instanz' })).toThrow(/ohne Adresse/)
  })
})

describe('datenortDerLibrary', () => {
  it('verbundene Kennungen tragen die Adresse, alle anderen die eigene Datenbank', () => {
    merkeVerbundeneLibraries(WEB, ['fern-1'], ['lokal-1'])
    expect(datenortDerLibrary('fern-1')).toEqual({ art: 'web-instanz', adresse: WEB })
    expect(datenortDerLibrary('lokal-1')).toEqual({ art: 'eigene-datenbank' })
  })

  it('eine Kennung an beiden Orten ist ein Fehler, kein Vorrang', () => {
    merkeVerbundeneLibraries(WEB, ['beide'], ['beide'])
    expect(() => datenortDerLibrary('beide')).toThrow(/auf diesem Gerät und an der Web-Instanz/)
  })

  it('Vergessen nimmt alle verbundenen Kennungen zurueck', () => {
    merkeVerbundeneLibraries(WEB, ['fern-1'], [])
    vergissVerbundeneLibraries()
    expect(datenortDerLibrary('fern-1')).toEqual({ art: 'eigene-datenbank' })
  })
})

describe('waehleUmsetzung je Library', () => {
  const umsetzungen = { mongodb: () => 'mongo', postgres: (db: unknown) => `sql:${String(db)}` }

  it('ohne Library wie bisher nach KS_DB_MODE', async () => {
    vi.stubEnv('KS_DB_MODE', 'postgres')
    expect(await waehleUmsetzung(umsetzungen)).toBe('sql:pglite-db')
    vi.stubEnv('KS_DB_MODE', 'mongodb')
    expect(await waehleUmsetzung(umsetzungen, { libraryId: 'lokal-1' })).toBe('mongo')
  })

  it('verbundene Library ohne dritte Umsetzung: Fehler statt Ausweichen auf lokal', async () => {
    vi.stubEnv('KS_DB_MODE', 'postgres')
    merkeVerbundeneLibraries(WEB, ['fern-1'], [])
    await expect(waehleUmsetzung(umsetzungen, { libraryId: 'fern-1' })).rejects.toThrow(/keinen Weg über die Web-Instanz/)
  })

  it('verbundene Library mit dritter Umsetzung bekommt Adresse und Kennung', async () => {
    vi.stubEnv('KS_DB_MODE', 'postgres')
    merkeVerbundeneLibraries(WEB, ['fern-1'], [])
    const mitFern = { ...umsetzungen, webInstanz: (ort: { adresse: string; libraryId: string }) => `fern:${ort.adresse}:${ort.libraryId}` }
    expect(await waehleUmsetzung(mitFern, { libraryId: 'fern-1' })).toBe(`fern:${WEB}:fern-1`)
  })
})

describe('Faehigkeiten je Library', () => {
  it('lokal ohne mehrere Nutzer, verbunden mit; die Instanz bleibt lokal', () => {
    expect(libraryHatMehrereNutzer({ art: 'eigene-datenbank' }, false)).toBe(false)
    expect(faehigkeitenDerLibrary('lokal', { art: 'eigene-datenbank' })).toEqual({ multipleUsers: false, webInstanzVerbinden: true })
    expect(faehigkeitenDerLibrary('lokal', { art: 'web-instanz', adresse: WEB })).toEqual({ multipleUsers: true, webInstanzVerbinden: true })
    expect(faehigkeitenDerLibrary('clerk', { art: 'eigene-datenbank' })).toEqual({ multipleUsers: true, webInstanzVerbinden: false })
  })
})
