// Ein schmaler Adapter, damit dieselbe Messung auf PGlite und auf einem
// PostgreSQL-Server (postgres.js, DATABASE_URL) laeuft. Unbekannter Treiber
// = Fehler, kein Rueckfall (no-silent-fallbacks).
import postgres from 'postgres'
import { oeffnePglite, ordnerGroesse, mb, speicher } from './gemeinsam.mjs'

/**
 * @param {{ art: 'pglite' | 'postgres', ordner?: string }} opts
 * @returns Objekt mit query(text, params) -> rows, exec(text), close(),
 *          speicher(), groesseMB(), hinweise (NOTICE-Texte), startMs
 */
export async function oeffneTreiber({ art, ordner }) {
  const hinweise = []
  if (art === 'pglite') {
    if (!ordner) throw new Error('Treiber pglite braucht einen Ordner')
    const { pg, startMs } = await oeffnePglite(ordner)
    const onNotice = (n) => hinweise.push(n.message)
    return {
      art,
      startMs,
      hinweise,
      query: async (text, params = []) => (await pg.query(text, params, { onNotice })).rows,
      exec: (text) => pg.exec(text, { onNotice }),
      close: () => pg.close(),
      speicher: () => speicher(pg),
      groesseMB: async () => mb(ordnerGroesse(ordner)),
      roh: pg,
    }
  }
  if (art === 'postgres') {
    const url = process.env.DATABASE_URL
    if (!url || !url.startsWith('postgres')) {
      throw new Error('Treiber postgres braucht DATABASE_URL=postgres://… (z. B. PostgreSQL 18 per Docker)')
    }
    const t0 = performance.now()
    // prepare: false -> unbenannte Anweisungen, also eigener Plan je Aufruf.
    // Wichtig fuer den Teil-Index je Library (WHERE library_id = …): ein
    // generischer Plan eines vorbereiteten Statements kann ihn nicht nutzen.
    const sql = postgres(url, { max: 1, prepare: false, onnotice: (n) => hinweise.push(n.message) })
    // postgres.js serialisiert einen String-Parameter an einer json/jsonb-Stelle
    // noch einmal mit JSON.stringify: aus '{"region":…}' wird der JSON-String
    // "{\"region\":…}". PGlite tut das nicht. Drizzle (drizzle-orm/postgres-js)
    // schaltet das ab; der rohe Treiber hier macht es ihm nach (Nachtrag P0).
    const durchreichen = (x) => x
    sql.options.serializers['114'] = durchreichen
    sql.options.serializers['3802'] = durchreichen
    await sql`SELECT 1`
    const startMs = performance.now() - t0
    return {
      art,
      startMs,
      hinweise,
      query: (text, params = []) => sql.unsafe(text, params),
      exec: (text) => sql.unsafe(text),
      close: () => sql.end(),
      speicher: () => speicher(null),
      groesseMB: async () => mb(Number((await sql`SELECT pg_database_size(current_database()) AS s`)[0].s)),
      roh: sql,
    }
  }
  throw new Error(`Unbekannter Treiber "${art}" (erlaubt: pglite, postgres)`)
}
