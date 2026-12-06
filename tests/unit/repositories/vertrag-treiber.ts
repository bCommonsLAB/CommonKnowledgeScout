/**
 * Treiber der Contract-Tests (Welle P1): Jeder Fall laeuft ueber die Fassade
 * des Repos, einmal mit `KS_DB_MODE=mongodb` gegen die Mongo-Attrappe und
 * einmal mit `KS_DB_MODE=postgres` gegen PGlite im Speicher; mit
 * `KS_TEST_POSTGRES_URL` zusaetzlich gegen einen PostgreSQL-18-Server.
 *
 * Jede Testdatei braucht dazu die beiden Mocks (vitest hebt nur Mocks der
 * Testdatei selbst an den Anfang):
 *
 *   vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
 *   vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))
 */
import { sql } from 'drizzle-orm'
import { vi } from 'vitest'
import { attrappe } from '../db/mongo-attrappe'
import { SERVER_URL_VARIABLE, pgliteTestDatenbank, serverTestDatenbank } from '../db/test-datenbank'
import { pgZustand } from './pg-zustand'

export interface VertragsTreiber {
  name: string
  oeffnen(): Promise<void>
  /** Vor jedem Fall: alle Daten weg. */
  leeren(): Promise<void>
  schliessen(): Promise<void>
}

const mongo: VertragsTreiber = {
  name: 'mongodb (Attrappe)',
  oeffnen: async () => { vi.stubEnv('KS_DB_MODE', 'mongodb') },
  leeren: async () => attrappe.leeren(),
  schliessen: async () => { vi.unstubAllEnvs() },
}

function sqlTreiber(name: string, oeffne: () => ReturnType<typeof pgliteTestDatenbank>, tabellen: string[]): VertragsTreiber {
  return {
    name,
    oeffnen: async () => {
      pgZustand.verbindung = await oeffne()
      vi.stubEnv('KS_DB_MODE', 'postgres')
    },
    leeren: async () => {
      if (!pgZustand.verbindung) throw new Error('Test-Datenbank ist nicht offen')
      await pgZustand.verbindung.db.execute(sql.raw(`TRUNCATE ${tabellen.join(', ')}`))
    },
    schliessen: async () => {
      await pgZustand.verbindung?.schliessen()
      pgZustand.verbindung = null
      vi.unstubAllEnvs()
    },
  }
}

/** Treiber fuer `describe.each`; `tabellen` werden vor jedem Fall geleert. */
export function vertragsTreiber(tabellen: string[]): VertragsTreiber[] {
  const treiber = [mongo, sqlTreiber('PGlite im Speicher', pgliteTestDatenbank, tabellen)]
  const serverUrl = process.env[SERVER_URL_VARIABLE]
  if (serverUrl) treiber.push(sqlTreiber(`PostgreSQL (${SERVER_URL_VARIABLE})`, () => serverTestDatenbank(serverUrl), tabellen))
  return treiber
}
