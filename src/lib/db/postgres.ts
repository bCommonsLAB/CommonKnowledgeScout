/**
 * @fileoverview Einziger Einstieg in die PostgreSQL-Datenhaltung (ADR 0013).
 *
 * Der Treiber folgt aus DATABASE_URL (`database-url.ts`):
 * - `postgres://…` → postgres.js ueber `drizzle-orm/postgres-js`
 * - `pglite:<ordner>` → PGlite mit Erweiterungen ueber `drizzle-orm/pglite`
 *
 * Welle P0: noch keine Domaene nutzt diese Datei. Fehlt DATABASE_URL, gibt es
 * deshalb erst bei der ersten Nutzung einen Fehler, nicht beim Start.
 *
 * Wie `mongodb-service.ts` haelt die Datei die Verbindung auf `globalThis`,
 * damit Hot-Reload in `next dev` keine zweite Verbindung oeffnet.
 */

import 'server-only'
import path from 'node:path'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { leseDatenbankZiel, type DatenbankZiel } from './database-url'
import { schema, type Schema } from './schema'

/** Drizzle-Datenbank, gleich fuer beide Treiber. */
export type Datenbank = PgDatabase<PgQueryResultHKT, Schema>

export interface DatenbankVerbindung {
  art: DatenbankZiel['art']
  db: Datenbank
  /** Spielt die Migrationen aus `ordner` ein (Drizzle-Migrator des Treibers). */
  migrieren(ordner: string): Promise<void>
  schliessen(): Promise<void>
}

/** Migrationsordner im Repo bzw. im Arbeitsverzeichnis des Servers. */
export function migrationsOrdner(): string {
  return path.join(process.cwd(), 'drizzle')
}

/** Oeffnet eine Verbindung zu einem ausdruecklich genannten Ziel (Tests, Werkzeuge). */
export async function oeffneDatenbank(ziel: DatenbankZiel): Promise<DatenbankVerbindung> {
  switch (ziel.art) {
    case 'postgres': {
      const [{ default: postgres }, { drizzle }, { migrate }] = await Promise.all([
        import('postgres'),
        import('drizzle-orm/postgres-js'),
        import('drizzle-orm/postgres-js/migrator'),
      ])
      const client = postgres(ziel.url, { onnotice: () => {} })
      const db = drizzle({ client, schema })
      return {
        art: ziel.art,
        db,
        migrieren: (ordner) => migrate(db, { migrationsFolder: ordner }),
        schliessen: () => client.end(),
      }
    }
    case 'pglite': {
      const [{ oeffnePglite }, { drizzle }, { migrate }] = await Promise.all([
        import('./pglite'),
        import('drizzle-orm/pglite'),
        import('drizzle-orm/pglite/migrator'),
      ])
      const client = await oeffnePglite(ziel.ordner)
      const db = drizzle({ client, schema })
      return {
        art: ziel.art,
        db,
        migrieren: (ordner) => migrate(db, { migrationsFolder: ordner }),
        schliessen: () => client.close(),
      }
    }
    default: {
      const unbekannt: never = ziel
      throw new Error(`Unbekannter Datenbank-Treiber: ${JSON.stringify(unbekannt)}`)
    }
  }
}

interface DatenbankZustand {
  verbindung: Promise<DatenbankVerbindung> | null
}

const globalKey = '__commonKnowledgeScoutPostgres__'
const g = globalThis as unknown as Record<string, DatenbankZustand | undefined>

function zustand(): DatenbankZustand {
  const vorhanden = g[globalKey]
  if (vorhanden) return vorhanden
  const neu: DatenbankZustand = { verbindung: null }
  g[globalKey] = neu
  return neu
}

/**
 * Liefert die Verbindung nach DATABASE_URL; oeffnet sie beim ersten Aufruf.
 * Fehlt DATABASE_URL oder ist sie unbekannt, wirft der erste Aufruf.
 */
export async function getDatenbank(): Promise<DatenbankVerbindung> {
  const z = zustand()
  if (!z.verbindung) {
    const ziel = leseDatenbankZiel(process.env.DATABASE_URL)
    const versuch = oeffneDatenbank(ziel)
    z.verbindung = versuch
    // Ein gescheiterter Versuch bleibt nicht haengen; der naechste Aufruf probiert neu.
    versuch.catch(() => {
      if (z.verbindung === versuch) z.verbindung = null
    })
  }
  return z.verbindung
}

/** Schliesst die Verbindung aus `getDatenbank()` (Tests, geordnetes Beenden). */
export async function schliesseDatenbank(): Promise<void> {
  const z = zustand()
  const offen = z.verbindung
  z.verbindung = null
  if (offen) await (await offen).schliessen()
}
