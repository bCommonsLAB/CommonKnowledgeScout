/**
 * @fileoverview Tests fuer electron/start-umgebung.js und electron/schema-vorab.js
 * (Welle O3): feste Werte des lokalen Modus an einer Stelle, eigener Pool je
 * Installation, Schema-Rechte wie in next-electron-rsc.
 */
import fs from 'fs'
import os from 'os'
import path from 'path'
import { createRequire } from 'module'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)

type Env = Record<string, string | undefined>
type Pool = 'umgebung' | 'datei' | 'neu'
interface StartUmgebung {
  POOL_DATEI: string
  datenOrdnerFuer: (userDataDir: string) => { daten: string; datenbank: string; medien: string }
  sichereWorkerPool: (env: Env, userDataDir: string) => Pool
  setzeLokaleUmgebung: (opts: { env: Env; userDataDir: string }) => { pool: Pool }
  setzeEntwicklungsUmgebung: (opts: { env: Env; projectDir: string; userDataDir: string }) => { envDatei: string | null; pool: Pool }
  brauchtMigrationen: (env: Env) => boolean
}
interface Schema { scheme: string; privileges: Record<string, boolean> }
interface SchemaVorab { registriereSchemaVorab: (protocol: { registerSchemesAsPrivileged: (s: Schema[]) => void }) => void }

const umgebung = require('../../../electron/start-umgebung.js') as StartUmgebung
const schemaVorab = require('../../../electron/schema-vorab.js') as SchemaVorab

describe('start-umgebung', () => {
  let tmp: string
  beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-start-')) })
  afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }) })

  it('setzt alle Werte des lokalen Modus und legt die Ordner an', () => {
    const env: Env = {}
    const { pool } = umgebung.setzeLokaleUmgebung({ env, userDataDir: tmp })
    const ordner = umgebung.datenOrdnerFuer(tmp)
    expect(env).toMatchObject({
      KS_AUTH_MODE: 'lokal', KS_DB_MODE: 'postgres', DATABASE_URL: `pglite:${ordner.datenbank}`,
      KS_MEDIA_MODE: 'lokal', KS_MEDIA_DIR: ordner.medien,
    })
    expect(pool).toBe('neu')
    expect(env.JOBS_WORKER_POOL_ID).toMatch(/^electron-[0-9a-f-]{36}$/)
    expect(env.INTERNAL_TEST_TOKEN).toBeTruthy()
    expect(fs.existsSync(ordner.datenbank) && fs.existsSync(ordner.medien)).toBe(true)
  })

  it('startet nicht, wenn die Systemumgebung einen festen Wert anders setzt', () => {
    const env: Env = { KS_AUTH_MODE: 'clerk', KS_DB_MODE: 'mongodb' }
    expect(() => umgebung.setzeLokaleUmgebung({ env, userDataDir: tmp })).toThrow(/KS_AUTH_MODE, KS_DB_MODE/)
    expect(env.KS_AUTH_MODE).toBe('clerk')
    const gleich: Env = { KS_AUTH_MODE: 'lokal' }
    expect(() => umgebung.setzeLokaleUmgebung({ env: gleich, userDataDir: tmp })).not.toThrow()
  })

  it('Pool je Installation: einmal erzeugt, danach aus der Datei; Umgebung hat Vorrang', () => {
    const erst: Env = {}
    expect(umgebung.sichereWorkerPool(erst, tmp)).toBe('neu')
    const wieder: Env = {}
    expect(umgebung.sichereWorkerPool(wieder, tmp)).toBe('datei')
    expect(wieder.JOBS_WORKER_POOL_ID).toBe(erst.JOBS_WORKER_POOL_ID)
    expect(umgebung.sichereWorkerPool({ JOBS_WORKER_POOL_ID: 'eigen' }, tmp)).toBe('umgebung')
    fs.writeFileSync(path.join(tmp, umgebung.POOL_DATEI), '  \n')
    expect(() => umgebung.sichereWorkerPool({}, tmp)).toThrow(/ist leer/)
  })

  it('Development: .env des Projekts, Systemumgebung gewinnt', () => {
    fs.writeFileSync(path.join(tmp, '.env'), 'KS_DB_MODE=postgres\nKS_AUTH_MODE=lokal\n')
    const env: Env = { KS_AUTH_MODE: 'clerk' }
    const { envDatei } = umgebung.setzeEntwicklungsUmgebung({ env, projectDir: tmp, userDataDir: tmp })
    expect(envDatei).toBe(path.join(tmp, '.env'))
    expect(env).toMatchObject({ KS_DB_MODE: 'postgres', KS_AUTH_MODE: 'clerk' })
  })

  it('Migrationen nur mit eigener Datenbank; ohne Modus ein Fehler', () => {
    expect(umgebung.brauchtMigrationen({ KS_DB_MODE: 'postgres' })).toBe(true)
    expect(umgebung.brauchtMigrationen({ KS_DB_MODE: 'mongodb' })).toBe(false)
    expect(() => umgebung.brauchtMigrationen({})).toThrow(/KS_DB_MODE/)
    expect(() => umgebung.brauchtMigrationen({ KS_DB_MODE: 'mysql' })).toThrow(/unbekannt/)
  })
})

describe('schema-vorab', () => {
  it('registriert die Rechte, die next-electron-rsc verlangt, und nimmt denselben Aufruf an', () => {
    const aufrufe: Schema[][] = []
    const protocol = { registerSchemesAsPrivileged: (s: Schema[]) => { aufrufe.push(s) } }
    schemaVorab.registriereSchemaVorab(protocol)
    expect(aufrufe).toEqual([[{ scheme: 'http', privileges: { standard: true, secure: true, supportFetchAPI: true } }]])
    expect(() => protocol.registerSchemesAsPrivileged([{ scheme: 'http', privileges: { standard: true, secure: true, supportFetchAPI: true } }])).not.toThrow()
    expect(() => protocol.registerSchemesAsPrivileged([{ scheme: 'http', privileges: { standard: true } }])).toThrow(/andere Schema-Rechte/)
    expect(aufrufe).toHaveLength(1)
  })

  it('next-electron-rsc verlangt noch dieselben Rechte', () => {
    const quelle = fs.readFileSync(require.resolve('next-electron-rsc'), 'utf8')
    const block = quelle.slice(quelle.indexOf('registerSchemesAsPrivileged'), quelle.indexOf('registerSchemesAsPrivileged') + 300)
    expect(block.replace(/\s+/g, ' ')).toMatch(/scheme: 'http', privileges: \{ standard: true, secure: true, supportFetchAPI: true, \}/)
  })
})
