/**
 * @fileoverview PGlite oeffnen: Erweiterungen laden, Hauptversion pruefen.
 *
 * Nur ueber `src/lib/db/postgres.ts` verwenden (einziger Einstieg, ADR 0013).
 *
 * Owner-Entscheid E9 (05.12.2026): PostgreSQL 18 auf dem Server, PGlite 0.5.x
 * (PostgreSQL 18.7) auf dem Geraet, Versionen fest gepinnt. Ein Datenordner
 * einer anderen Hauptversion laesst sich nicht oeffnen; PGlite meldet dann nur
 * „PGlite failed to initialize properly“ (Probe, Abschnitt 7). Darum liest
 * diese Datei vorher `PG_VERSION` und meldet einen Wechsel ausdruecklich.
 */

import 'server-only'
import fs from 'node:fs'
import path from 'node:path'
import type { PGlite } from '@electric-sql/pglite'

/** Hauptversion, die zu den gepinnten Paketen gehoert (E9). */
export const PGLITE_HAUPTVERSION = '18'

/**
 * Namen der Erweiterungen. Die Desktop-App spielt die Migrationen vor dem Start
 * mit derselben Liste ein (`electron/datenbank-start.js`, Test vergleicht).
 */
export const PGLITE_ERWEITERUNGEN = ['vector', 'pg_trgm', 'unaccent', 'citext', 'btree_gin'] as const

/** Ordnerangabe fuer eine fluechtige Datenbank im Arbeitsspeicher. */
export const PGLITE_IM_SPEICHER = 'memory://'

/**
 * Prueft `PG_VERSION` eines bestehenden Datenordners. Ein neuer oder leerer
 * Ordner ist in Ordnung; eine andere Hauptversion ist ein Fehler.
 */
export function pruefePgliteHauptversion(ordner: string): void {
  if (ordner.startsWith(PGLITE_IM_SPEICHER)) return
  const datei = path.join(ordner, 'PG_VERSION')
  if (!fs.existsSync(datei)) return
  const version = fs.readFileSync(datei, 'utf8').trim()
  if (version !== PGLITE_HAUPTVERSION) {
    throw new Error(
      `Datenordner ${ordner} stammt von PostgreSQL ${version}, diese App nutzt PostgreSQL ${PGLITE_HAUPTVERSION}. ` +
        'Ein Wechsel der Hauptversion braucht eine Datenuebernahme (Sicherung, neuer Ordner, Rueckspielen).'
    )
  }
}

/**
 * Oeffnet PGlite mit den fuenf Erweiterungen aus ADR 0013 / Probe O0:
 * pgvector, pg_trgm, unaccent, citext, btree_gin. PostGIS kommt erst, wenn
 * eine Tabelle es braucht.
 */
export async function oeffnePglite(ordner: string): Promise<PGlite> {
  pruefePgliteHauptversion(ordner)
  if (!ordner.startsWith(PGLITE_IM_SPEICHER)) {
    fs.mkdirSync(ordner, { recursive: true })
  }
  // Dynamisch: der Server-Pfad (postgres://) laedt kein WebAssembly.
  const [{ PGlite }, { vector }, { pg_trgm }, { unaccent }, { citext }, { btree_gin }] = await Promise.all([
    import('@electric-sql/pglite'),
    import('@electric-sql/pglite-pgvector'),
    import('@electric-sql/pglite/contrib/pg_trgm'),
    import('@electric-sql/pglite/contrib/unaccent'),
    import('@electric-sql/pglite/contrib/citext'),
    import('@electric-sql/pglite/contrib/btree_gin'),
  ])
  const extensions = { vector, pg_trgm, unaccent, citext, btree_gin } satisfies Record<
    (typeof PGLITE_ERWEITERUNGEN)[number],
    unknown
  >
  return PGlite.create({ dataDir: ordner, extensions })
}
