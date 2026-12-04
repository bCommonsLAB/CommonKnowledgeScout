/**
 * Rauchtest Welle P0 (ADR 0013): PGlite im Testprozess immer; PostgreSQL 18
 * nur, wenn KS_TEST_POSTGRES_URL gesetzt ist (CI-Dienst, lokales Docker).
 * Ohne die Variable meldet vitest den Server-Teil als uebersprungen.
 */
import { afterAll, beforeAll, describe, it } from 'vitest'
import type { DatenbankVerbindung } from '@/lib/db/postgres'
import { rauchtest } from './rauchtest'
import { SERVER_URL_VARIABLE, pgliteTestDatenbank, serverTestDatenbank } from './test-datenbank'

describe('Datenhaltung PostgreSQL: PGlite im Speicher', () => {
  let verbindung: DatenbankVerbindung
  beforeAll(async () => {
    verbindung = await pgliteTestDatenbank()
  }, 60_000)
  afterAll(async () => {
    await verbindung?.schliessen()
  })

  it('migriert und besteht den Rauchtest', async () => {
    await rauchtest(verbindung)
  }, 60_000)

  it('spielt Migrationen ein zweites Mal ohne Fehler ein', async () => {
    const { MIGRATIONEN } = await import('./test-datenbank')
    await verbindung.migrieren(MIGRATIONEN)
  })
})

const serverUrl = process.env[SERVER_URL_VARIABLE]

describe.skipIf(!serverUrl)(`Datenhaltung PostgreSQL: Server (${SERVER_URL_VARIABLE})`, () => {
  let verbindung: DatenbankVerbindung
  beforeAll(async () => {
    verbindung = await serverTestDatenbank(serverUrl as string)
  }, 60_000)
  afterAll(async () => {
    await verbindung?.schliessen()
  })

  it('migriert und besteht den Rauchtest', async () => {
    await rauchtest(verbindung)
  }, 60_000)
})
