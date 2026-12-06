// Gemeinsame Arbeit der Electron-Probe: PGlite oeffnen, 5.000 Abschnitte mit
// vector(1024) erzeugen, HNSW-Index bauen, eine Vektorabfrage. Laeuft einmal
// im Electron-Hauptprozess und einmal in einem worker_thread.
import fs from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { vector } from '@electric-sql/pglite-pgvector'

export async function arbeit(ordner, zeilen = 5000) {
  fs.rmSync(ordner, { recursive: true, force: true })
  fs.mkdirSync(ordner, { recursive: true })
  const zeiten = {}
  const schritt = async (name, fn) => {
    const t0 = performance.now()
    const r = await fn()
    zeiten[name] = Math.round(performance.now() - t0)
    return r
  }
  const pg = await schritt('start', () => PGlite.create({ dataDir: ordner, extensions: { vector } }))
  await pg.exec('CREATE EXTENSION IF NOT EXISTS vector')
  await pg.exec('CREATE TABLE t (id int PRIMARY KEY, e vector(1024))')
  // Zufallsvektoren im Server erzeugen: WHERE g > 0 erzwingt eine neue Zeile je g.
  await schritt('einfuegen', () => pg.exec(`INSERT INTO t
    SELECT g, (SELECT array_agg(random()::real) FROM generate_series(1, 1024) WHERE g > 0)::vector
    FROM generate_series(1, ${zeilen}) g`))
  await schritt('hnsw', () => pg.exec('CREATE INDEX ON t USING hnsw (e vector_cosine_ops)'))
  const treffer = await schritt('abfrage', async () => (await pg.query(
    `SELECT id FROM t ORDER BY e <=> (SELECT e FROM t WHERE id = 1) LIMIT 5`)).rows.map((r) => r.id))
  const version = (await pg.query('SELECT version() AS v')).rows[0].v
  await pg.close()
  return { zeiten, treffer, version: version.split(' on ')[0] }
}
