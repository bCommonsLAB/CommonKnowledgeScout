// Teil 1 der Probe: Startet PGlite mit Ablage im Dateisystem und prueft die
// Erweiterungen aus der Analyse (Abschnitt 3.1): pgvector, pg_trgm, unaccent,
// citext, btree_gin. Gibt Versionen, Startzeiten und Grundeinstellungen aus.
//
// Aufruf: pnpm erweiterungen   (im Ordner scripts/probe-pglite)
import fs from 'node:fs'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { DATEN, oeffnePglite, ordnerGroesse, mb, speicher, schreibeErgebnis } from './gemeinsam.mjs'

// package.json ist nicht exportiert; direkt aus node_modules lesen.
const paketVersion = (name) =>
  JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'node_modules', name, 'package.json'), 'utf8')).version

const ordner = path.join(DATEN, 'erweiterungen')
fs.rmSync(ordner, { recursive: true, force: true })

// Kalter Start: initdb in einen leeren Ordner.
const kalt = await oeffnePglite(ordner)
let pg = kalt.pg
await pg.close()
// Warmer Start: bestehenden Ordner wieder oeffnen.
const warm = await oeffnePglite(ordner)
pg = warm.pg

const einzeln = async (sql, params) => (await pg.query(sql, params)).rows
const server = (await einzeln('SELECT version() AS v, current_setting(\'server_version_num\') AS num'))[0]

const gesucht = ['vector', 'pg_trgm', 'unaccent', 'citext', 'btree_gin']
for (const ext of gesucht) await pg.exec(`CREATE EXTENSION IF NOT EXISTS ${ext}`)
const installiert = await einzeln(
  `SELECT extname, extversion FROM pg_extension WHERE extname = ANY($1) ORDER BY extname`,
  [gesucht],
)
const verfuegbar = await einzeln(
  `SELECT name, default_version FROM pg_available_extensions ORDER BY name`,
)

// Rauchtests je Erweiterung: jede muss eine typische Abfrage ausfuehren.
const rauch = {}
const pruefe = async (name, sql) => {
  try {
    // exec, weil einige Tests mehrere Anweisungen enthalten; gezeigt wird das letzte Ergebnis.
    const alle = await pg.exec(sql)
    rauch[name] = { ok: true, wert: alle[alle.length - 1]?.rows?.[0] ?? null }
  } catch (err) {
    rauch[name] = { ok: false, fehler: String(err?.message ?? err) }
  }
}
await pg.exec(`CREATE TABLE t_vec (id int, e halfvec, f vector(1024))`)
await pg.exec(`INSERT INTO t_vec SELECT g, array_fill(0.01::real, ARRAY[2048])::halfvec,
                 array_fill(0.02::real, ARRAY[1024])::vector FROM generate_series(1,50) g`)
await pruefe('halfvec_2048_hnsw', `CREATE INDEX ON t_vec USING hnsw ((e::halfvec(2048)) halfvec_cosine_ops);
  SELECT count(*) AS indizes FROM pg_indexes WHERE tablename = 't_vec'`)
await pruefe('vector_1024_hnsw', `CREATE INDEX ON t_vec USING hnsw (f vector_cosine_ops);
  SELECT (SELECT f <=> f FROM t_vec LIMIT 1) AS distanz`)
await pruefe('vector_2048_hnsw_grenze', `CREATE TABLE t_v2 (e vector(2048));
  CREATE INDEX ON t_v2 USING hnsw (e vector_cosine_ops); SELECT 1 AS unerwartet`)
await pruefe('pg_trgm', `SELECT similarity('Klimamassnahmen', 'Klimamaßnahmen') AS sim`)
await pruefe('unaccent', `SELECT unaccent('Müller Straße Brixen-Bressanone è') AS u`)
await pruefe('citext', `SELECT 'Jemand@Example.org'::citext = 'jemand@example.org'::citext AS gleich`)
await pruefe('btree_gin', `CREATE TABLE t_gin (library_id text, doc_meta_json jsonb);
  CREATE INDEX ON t_gin USING gin (library_id, doc_meta_json jsonb_path_ops);
  SELECT count(*) AS indizes FROM pg_indexes WHERE tablename = 't_gin'`)
const einstellungen = {}
for (const name of ['shared_buffers', 'work_mem', 'maintenance_work_mem', 'max_connections',
  'max_parallel_maintenance_workers', 'max_parallel_workers_per_gather', 'fsync', 'synchronous_commit',
  'wal_level', 'hnsw.ef_search', 'hnsw.iterative_scan', 'temp_buffers']) {
  try { einstellungen[name] = (await einzeln(`SELECT current_setting($1) AS s`, [name]))[0].s }
  catch (err) { einstellungen[name] = `nicht lesbar: ${err?.message ?? err}` }
}

const ergebnis = {
  zeitpunkt: new Date().toISOString(),
  node: process.version,
  plattform: `${process.platform}-${process.arch}`,
  pakete: {
    '@electric-sql/pglite': paketVersion('@electric-sql/pglite'),
    '@electric-sql/pglite-pgvector': paketVersion('@electric-sql/pglite-pgvector'),
  },
  server,
  startParameter: PGlite.defaultStartParams ?? null,
  kaltStartMs: Math.round(kalt.startMs),
  warmStartMs: Math.round(warm.startMs),
  leereDatenbankMB: mb(ordnerGroesse(ordner)),
  speicherNachStart: speicher(pg),
  installiert,
  rauchtests: rauch,
  einstellungen,
  verfuegbareErweiterungen: verfuegbar.map((e) => `${e.name} ${e.default_version}`),
}
await pg.close()
console.log(JSON.stringify({ ...ergebnis, verfuegbareErweiterungen: verfuegbar.length }, null, 2))
schreibeErgebnis('erweiterungen', ergebnis)
