/**
 * @fileoverview Tests fuer electron/datenbank-start.js (Welle O3): Migrationen
 * beim Start der Desktop-App, einmal und vollstaendig, gegen einen echten
 * PGlite-Ordner. Dazu der Abgleich mit `src/lib/db/pglite.ts`, das der
 * Main-Prozess nicht laden kann.
 */
import fs from 'fs'
import os from 'os'
import path from 'path'
import { createRequire } from 'module'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PGLITE_ERWEITERUNGEN, PGLITE_HAUPTVERSION } from '@/lib/db/pglite'

const require = createRequire(import.meta.url)

interface Ergebnis { ordner: string; migrationen: number; vorher: number; nachher: number }
interface DatenbankStart {
  PGLITE_HAUPTVERSION: string
  PGLITE_ERWEITERUNGEN: string[]
  pgliteOrdnerAus: (url: string | undefined) => string
  pruefeHauptversion: (ordner: string) => void
  leseJournal: (ordner: string) => string[]
  spieleMigrationenEin: (opts: { databaseUrl: string | undefined; migrationsOrdner: string }) => Promise<Ergebnis>
  fehlerText: (err: unknown, logHinweis: string) => string
}

const start = require('../../../electron/datenbank-start.js') as DatenbankStart
const MIGRATIONEN = path.resolve(__dirname, '../../../drizzle')

describe('datenbank-start: passt zu src/lib/db/pglite.ts', () => {
  it('gleiche Hauptversion und gleiche Erweiterungen', () => {
    expect(start.PGLITE_HAUPTVERSION).toBe(PGLITE_HAUPTVERSION)
    expect(start.PGLITE_ERWEITERUNGEN).toEqual([...PGLITE_ERWEITERUNGEN])
  })
})

describe('datenbank-start: Pruefungen vor dem Oeffnen', () => {
  let tmp: string
  beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-db-start-')) })
  afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }) })

  it('verlangt pglite:<ordner>, keinen Server und keine fluechtige Datenbank', () => {
    expect(start.pgliteOrdnerAus('pglite:C:/daten/db')).toBe('C:/daten/db')
    expect(() => start.pgliteOrdnerAus(undefined)).toThrow(/pglite:<ordner>/)
    expect(() => start.pgliteOrdnerAus('pglite:')).toThrow(/pglite:<ordner>/)
    expect(() => start.pgliteOrdnerAus('postgres://h/db')).toThrow(/PostgreSQL-Server/)
    expect(() => start.pgliteOrdnerAus('pglite:memory://')).toThrow(/fluechtige/)
  })

  it('liest das Journal des Repos und meldet fehlende Dateien', () => {
    const tags = start.leseJournal(MIGRATIONEN)
    expect(tags[0]).toMatch(/^0000_/)
    expect(tags.length).toBe(fs.readdirSync(MIGRATIONEN).filter((d) => d.endsWith('.sql')).length)
    expect(() => start.leseJournal(tmp)).toThrow(/Migrationen fehlen im Programmpaket/)
    fs.mkdirSync(path.join(tmp, 'meta'))
    fs.writeFileSync(path.join(tmp, 'meta', '_journal.json'), JSON.stringify({ entries: [{ tag: '0000_x' }] }))
    expect(() => start.leseJournal(tmp)).toThrow(/0000_x\.sql fehlt/)
  })

  it('weist einen Datenordner einer anderen Hauptversion ab', () => {
    start.pruefeHauptversion(tmp)
    fs.writeFileSync(path.join(tmp, 'PG_VERSION'), '17\n')
    expect(() => start.pruefeHauptversion(tmp)).toThrow(/PostgreSQL 17.*PostgreSQL 18/)
  })

  it('Fehlertext nennt Grund und Protokoll', () => {
    const text = start.fehlerText(new Error('Platte voll'), 'Protokoll: C:/log.txt')
    expect(text).toMatch(/startet deshalb nicht/)
    expect(text).toContain('Grund: Platte voll')
    expect(text).toContain('Protokoll: C:/log.txt')
  })
})

describe('datenbank-start: Einspielen in einen leeren Ordner', () => {
  let tmp: string
  beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-db-migr-')) })
  afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }) })

  it('erster Start spielt alle ein, zweiter Start keine', async () => {
    const databaseUrl = `pglite:${path.join(tmp, 'datenbank')}`
    const erster = await start.spieleMigrationenEin({ databaseUrl, migrationsOrdner: MIGRATIONEN })
    expect(erster.vorher).toBe(0)
    expect(erster.nachher).toBe(erster.migrationen)
    const zweiter = await start.spieleMigrationenEin({ databaseUrl, migrationsOrdner: MIGRATIONEN })
    expect(zweiter).toMatchObject({ vorher: erster.nachher, nachher: erster.nachher })
    expect(fs.readFileSync(path.join(tmp, 'datenbank', 'PG_VERSION'), 'utf8').trim()).toBe(PGLITE_HAUPTVERSION)
  }, 120_000)
})
