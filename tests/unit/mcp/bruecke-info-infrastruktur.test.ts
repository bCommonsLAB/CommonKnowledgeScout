/**
 * 14.12.2026: bruecke_info legt offen, welche Datenbank und welcher
 * Secretary hinter der Tuer stehen — ohne Zugangsdaten.
 */
import { describe, expect, it } from 'vitest'
import { hostOhneZugang, infrastrukturAus } from '@/lib/mcp/bruecke-info-infrastruktur'

const GEHEIM = 's3cr3t-passwort'
const MONGO = `mongodb+srv://ksadmin:${GEHEIM}@cluster0.abcde.mongodb.net/?retryWrites=true&appName=ks`

describe('hostOhneZugang', () => {
  it('schneidet Schema, Zugangsdaten, Pfad und Abfrage ab', () => {
    expect(hostOhneZugang(MONGO)).toEqual({ host: 'cluster0.abcde.mongodb.net', pfad: '' })
    expect(hostOhneZugang('postgres://u:p@db.example:5432/ks?ssl=true')).toEqual({ host: 'db.example:5432', pfad: 'ks' })
    expect(hostOhneZugang('mongodb://a:b@h1:27017,h2:27017/x')).toEqual({ host: 'h1:27017,h2:27017', pfad: 'x' })
  })
})

describe('infrastrukturAus', () => {
  const env = {
    KS_DB_MODE: 'mongodb',
    MONGODB_URI: MONGO,
    MONGODB_DATABASE_NAME: 'common-knowledge-scout-prod',
    SECRETARY_SERVICE_URL: 'https://ksadmin:pw@secretary.example.org:8443/api?key=abc',
  }

  it('nennt Modus, Datenbankname, Fingerabdruck und Secretary-Herkunft', () => {
    const info = infrastrukturAus(env)
    expect(info.datenbankModus).toBe('mongodb')
    expect(info.mongodb).toMatchObject({ art: 'mongodb', name: 'common-knowledge-scout-prod' })
    expect(info.mongodb?.kennung).toMatch(/^[0-9a-f]{12}$/)
    expect(info.postgres).toBeNull()
    expect(info.secretary).toBe('https://secretary.example.org:8443')
  })

  it('gibt nie Zugangsdaten, Server-Adresse der Datenbank oder Schluessel aus', () => {
    const text = JSON.stringify(infrastrukturAus(env))
    for (const verboten of [GEHEIM, 'ksadmin', 'cluster0', 'mongodb.net', 'key=abc', '/api', 'pw@']) {
      expect(text).not.toContain(verboten)
    }
  })

  it('gleiche Datenbank an zwei Tueren = gleiche kennung; anderer Name = andere', () => {
    const anderesPasswort = { ...env, MONGODB_URI: MONGO.replace(GEHEIM, 'anderes') }
    expect(infrastrukturAus(anderesPasswort).mongodb?.kennung).toBe(infrastrukturAus(env).mongodb?.kennung)
    const andereDb = { ...env, MONGODB_DATABASE_NAME: 'common-knowledge-scout-dev' }
    expect(infrastrukturAus(andereDb).mongodb?.kennung).not.toBe(infrastrukturAus(env).mongodb?.kennung)
  })

  it('nicht Konfiguriertes ist ausdruecklich null bzw. benannt', () => {
    const info = infrastrukturAus({})
    expect(info).toMatchObject({ datenbankModus: 'KS_DB_MODE nicht gesetzt', mongodb: null, postgres: null, secretary: null })
    expect(infrastrukturAus({ SECRETARY_SERVICE_URL: 'kein url' }).secretary).toBe('ungültige Adresse in SECRETARY_SERVICE_URL')
  })

  it('PostgreSQL und PGlite', () => {
    expect(infrastrukturAus({ DATABASE_URL: 'postgres://u:p@db:5432/ks' }).postgres).toMatchObject({ art: 'postgres', name: 'ks' })
    const pg = infrastrukturAus({ DATABASE_URL: 'pglite:C:/Daten/ks' }).postgres
    expect(pg).toMatchObject({ art: 'pglite', name: null })
    expect(JSON.stringify(pg)).not.toContain('Daten')
  })
})
