import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { leseDatenbankZiel } from '@/lib/db/database-url'
import { pruefePgliteHauptversion } from '@/lib/db/pglite'
import { getDatenbank, schliesseDatenbank } from '@/lib/db/postgres'

describe('leseDatenbankZiel', () => {
  it('erkennt postgres:// und postgresql://', () => {
    expect(leseDatenbankZiel('postgres://u:p@h:5432/db')).toEqual({ art: 'postgres', url: 'postgres://u:p@h:5432/db' })
    expect(leseDatenbankZiel('postgresql://h/db').art).toBe('postgres')
  })

  it('erkennt pglite:<ordner> und pglite:memory://', () => {
    expect(leseDatenbankZiel('pglite:/daten/ks')).toEqual({ art: 'pglite', ordner: '/daten/ks' })
    expect(leseDatenbankZiel('pglite:memory://')).toEqual({ art: 'pglite', ordner: 'memory://' })
  })

  it('wirft bei fehlendem oder leerem Wert', () => {
    expect(() => leseDatenbankZiel(undefined)).toThrow(/DATABASE_URL fehlt/)
    expect(() => leseDatenbankZiel('  ')).toThrow(/DATABASE_URL fehlt/)
  })

  it('wirft bei pglite ohne Ordner', () => {
    expect(() => leseDatenbankZiel('pglite:')).toThrow(/ohne Ordner/)
  })

  it('wirft bei unbekanntem Format und nennt nur das Praefix', () => {
    expect(() => leseDatenbankZiel('mongodb://u:geheim@h/db')).toThrow(/"mongodb:"/)
    expect(() => leseDatenbankZiel('mongodb://u:geheim@h/db')).not.toThrow(/geheim/)
    expect(() => leseDatenbankZiel('irgendwas')).toThrow(/ohne Schema/)
  })
})

describe('pruefePgliteHauptversion', () => {
  const ordner: string[] = []
  afterEach(() => {
    for (const o of ordner.splice(0)) fs.rmSync(o, { recursive: true, force: true })
  })
  const neuerOrdner = (version?: string) => {
    const o = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-pglite-'))
    ordner.push(o)
    if (version !== undefined) fs.writeFileSync(path.join(o, 'PG_VERSION'), `${version}\n`)
    return o
  }

  it('laesst neue Ordner und Hauptversion 18 durch', () => {
    expect(() => pruefePgliteHauptversion(neuerOrdner())).not.toThrow()
    expect(() => pruefePgliteHauptversion(neuerOrdner('18'))).not.toThrow()
    expect(() => pruefePgliteHauptversion('memory://')).not.toThrow()
  })

  it('meldet einen Ordner einer anderen Hauptversion ausdruecklich', () => {
    expect(() => pruefePgliteHauptversion(neuerOrdner('19'))).toThrow(/PostgreSQL 19.*PostgreSQL 18/)
  })
})

describe('getDatenbank', () => {
  afterEach(async () => {
    await schliesseDatenbank()
    vi.unstubAllEnvs()
  })

  it('wirft erst beim ersten Aufruf, wenn DATABASE_URL fehlt', async () => {
    vi.stubEnv('DATABASE_URL', '')
    await expect(getDatenbank()).rejects.toThrow(/DATABASE_URL fehlt/)
  })

  it('oeffnet PGlite nach DATABASE_URL und liefert dieselbe Verbindung erneut', async () => {
    vi.stubEnv('DATABASE_URL', 'pglite:memory://')
    const a = await getDatenbank()
    const b = await getDatenbank()
    expect(a.art).toBe('pglite')
    expect(b).toBe(a)
  }, 60_000)
})
