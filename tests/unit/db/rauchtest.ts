/**
 * Rauchtest der Datenhaltung, gleich fuer beide Treiber (ADR 0013): Migration,
 * Hauptversion 18, die fuenf Erweiterungen und je eine Abfrage, die sie nutzt.
 */
import { sql } from 'drizzle-orm'
import { expect } from 'vitest'
import type { DatenbankVerbindung } from '@/lib/db/postgres'
import { MIGRATIONEN, zeilen } from './test-datenbank'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ERWARTETE_ERWEITERUNGEN = ['btree_gin', 'citext', 'pg_trgm', 'unaccent', 'vector']

export async function rauchtest(verbindung: DatenbankVerbindung): Promise<void> {
  const { db } = verbindung

  const [version] = zeilen<{ v: string }>(
    await db.execute(sql`SELECT current_setting('server_version') AS v`)
  )
  expect(version.v.split('.')[0]).toBe('18')

  const erweiterungen = zeilen<{ extname: string }>(
    await db.execute(sql`SELECT extname FROM pg_extension WHERE extname <> 'plpgsql' ORDER BY extname`)
  ).map((z) => z.extname)
  expect(erweiterungen).toEqual(ERWARTETE_ERWEITERUNGEN)

  const migrationen = zeilen<{ n: number }>(
    await db.execute(sql`SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`)
  )
  const journal = JSON.parse(readFileSync(join(MIGRATIONEN, 'meta', '_journal.json'), 'utf8')) as { entries: unknown[] }
  expect(migrationen[0].n).toBe(journal.entries.length)

  // Eine Tabelle nur fuer diesen Test; TEMP verschwindet mit der Sitzung.
  await db.execute(sql`
    CREATE TEMP TABLE rauch (
      id int PRIMARY KEY,
      name citext NOT NULL,
      text text NOT NULL,
      meta jsonb NOT NULL,
      embedding vector(3) NOT NULL
    )`)
  await db.execute(sql`CREATE INDEX ON rauch USING gin (id, meta)`)
  await db.execute(sql`CREATE INDEX ON rauch USING hnsw (embedding vector_cosine_ops)`)
  await db.execute(sql`
    INSERT INTO rauch VALUES
      (1, 'Bozen', 'Klimamaßnahmen in Südtirol', '{"region":"Süd"}', '[1,0,0]'),
      (2, 'Meran', 'Wassernutzung im Vinschgau', '{"region":"West"}', '[0,1,0]')`)

  const naechster = zeilen<{ id: number }>(await db.execute(
    sql`SELECT id FROM rauch ORDER BY embedding <=> '[0.9,0.1,0]'::vector LIMIT 1`
  ))
  expect(naechster[0].id).toBe(1)

  const ohneGross = zeilen<{ id: number }>(await db.execute(sql`SELECT id FROM rauch WHERE name = 'BOZEN'`))
  expect(ohneGross.map((z) => z.id)).toEqual([1])

  const ohneAkzent = zeilen<{ t: string }>(await db.execute(sql`SELECT unaccent('Südtirol') AS t`))
  expect(ohneAkzent[0].t).toBe('Sudtirol')

  const aehnlich = zeilen<{ id: number }>(await db.execute(
    sql`SELECT id FROM rauch WHERE similarity(text, 'Klimamassnahmen') > 0.2 ORDER BY id`
  ))
  expect(aehnlich.map((z) => z.id)).toEqual([1])

  const gefiltert = zeilen<{ id: number }>(await db.execute(
    sql`SELECT id FROM rauch WHERE id = 2 AND meta @> '{"region":"West"}'::jsonb`
  ))
  expect(gefiltert.map((z) => z.id)).toEqual([2])

  await db.execute(sql`DROP TABLE rauch`)
}
