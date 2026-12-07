/**
 * @fileoverview Index je Library in PostgreSQL/PGlite: Grundoperationen (Welle P6).
 *
 * Eine Library = alle Zeilen von `index_dokumente` mit ihrer `library_id`.
 * Die Repos (`index-meta-lesen`, `index-abschnitte-repo`, `vector-repo`, …)
 * druecken ihre Abfragen mit diesen Operationen und der Filter-Beschreibung
 * aus; die Galerie-, Facetten- und Vektorabfragen stehen in `index-sql-*.ts`.
 *
 * Schreiben wie `$set` in MongoDB: Felder des neuen Dokuments ersetzen die
 * gleichnamigen, andere bleiben stehen; Pfade mit Punkt legen fehlende
 * Zwischenobjekte an. `undefined` wird wie bei BSON zu `null`.
 */

import 'server-only'
import { sql, type SQL } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { indexDokumente as t } from '@/lib/db/schema'
import type { IndexFilter } from './index-filter'
import { filterSql, jsonPfad, pfadText } from './index-filter-sql'
import { alsDoc, auswahlSql, sortSql, type IndexDoc, type IndexProjektion, type IndexSortierung, type RohZeile } from './index-sql-hilfen'
import { alsIndexZeile } from './index-sql-zeile'
import { zeilenAus } from './sql-zeilen'

export interface FindeOptionen {
  projektion?: IndexProjektion
  sortierung?: IndexSortierung
  ueberspringen?: number
  anzahl?: number
}

export interface SetzeErgebnis {
  getroffen: number
  geaendert: number
}

/** `jsonb_set` entlang eines Pfads; fehlende Zwischenobjekte entstehen. */
function setzePfad(basis: SQL, teile: string[], wert: SQL): SQL {
  const [kopf, ...rest] = teile
  const neu = rest.length === 0 ? wert : setzePfad(sql`coalesce(${basis} -> ${kopf}::text, '{}'::jsonb)`, rest, wert)
  return sql`jsonb_set(${basis}, ARRAY[${kopf}::text], ${neu}, true)`
}

const FESTE_FELDER = new Set(['_id', 'kind', 'fileId', 'libraryId'])

export class SqlIndex {
  constructor(private readonly db: Datenbank, readonly libraryId: string) {}

  /** Bedingung: diese Library und der Filter. */
  wo(filter: IndexFilter): SQL {
    return sql`${t.libraryId} = ${this.libraryId} AND ${filterSql(filter)}`
  }

  async zeilen<T>(abfrage: SQL): Promise<T[]> {
    return zeilenAus<T>(await this.db.execute(abfrage))
  }

  async finde(filter: IndexFilter, o: FindeOptionen = {}): Promise<IndexDoc[]> {
    const grenze = o.anzahl !== undefined && o.anzahl > 0 ? sql`LIMIT ${o.anzahl}` : sql``
    const ab = o.ueberspringen !== undefined && o.ueberspringen > 0 ? sql`OFFSET ${o.ueberspringen}` : sql``
    const roh = await this.zeilen<RohZeile>(
      sql`SELECT ${auswahlSql(o.projektion)} FROM ${t} WHERE ${this.wo(filter)} ORDER BY ${sortSql(o.sortierung)} ${grenze} ${ab}`,
    )
    return roh.map(alsDoc)
  }

  async eins(filter: IndexFilter, projektion?: IndexProjektion): Promise<IndexDoc | null> {
    const [doc] = await this.finde(filter, { projektion, anzahl: 1 })
    return doc ?? null
  }

  async zaehle(filter: IndexFilter, grenze?: number): Promise<number> {
    const innen = grenze ? sql`SELECT 1 FROM ${t} WHERE ${this.wo(filter)} LIMIT ${grenze}` : sql`SELECT 1 FROM ${t} WHERE ${this.wo(filter)}`
    const [z] = await this.zeilen<{ n: number | string }>(sql`SELECT count(*) AS n FROM (${innen}) AS x`)
    return Number(z.n)
  }

  /** Verschiedene Werte eines Feldes (Listen ausgepackt) wie `distinct`. */
  async verschiedene(feld: string, filter: IndexFilter): Promise<unknown[]> {
    if (feld === 'fileId') {
      const z = await this.zeilen<{ w: string }>(sql`SELECT DISTINCT ${t.fileId} AS w FROM ${t} WHERE ${this.wo(filter)}`)
      return z.map((r) => r.w)
    }
    const z = await this.zeilen<{ w: string }>(
      sql`SELECT DISTINCT w.v::text AS w FROM ${t}, jsonb_path_query(${t.daten}, ${jsonPfad(feld, true)}::jsonpath) AS w(v) WHERE ${this.wo(filter)}`,
    )
    return z.map((r) => JSON.parse(r.w) as unknown)
  }

  /** `$set`/`$unset` an einem (`mehrere: false`, erstes nach Kennung) oder allen Treffern. */
  async setze(filter: IndexFilter, set: Record<string, unknown>, unset: string[], mehrere: boolean): Promise<SetzeErgebnis> {
    for (const feld of [...Object.keys(set), ...unset]) {
      if (FESTE_FELDER.has(feld)) throw new Error(`Index: ${feld} laesst sich nicht per Feld-Update aendern`)
    }
    let daten: SQL = sql`${t.daten}`
    for (const [feld, wert] of Object.entries(set)) daten = setzePfad(daten, feld.split('.'), sql`${JSON.stringify(wert === undefined ? null : wert)}::jsonb`)
    for (const feld of unset) daten = sql`(${daten} #- ${pfadText(feld)})`
    const ziel = mehrere
      ? this.wo(filter)
      : sql`${t.libraryId} = ${this.libraryId} AND ${t.id} = (SELECT ${t.id} FROM ${t} WHERE ${this.wo(filter)} ORDER BY ${t.id} COLLATE "C" LIMIT 1)`
    const z = await this.zeilen<{ geaendert: boolean }>(
      sql`UPDATE ${t} SET daten = ${daten} WHERE ${ziel} RETURNING (old.daten IS DISTINCT FROM new.daten) AS geaendert`,
    )
    return { getroffen: z.length, geaendert: z.filter((r) => r.geaendert).length }
  }

  /** Anlegen oder Felder ersetzen (`updateOne({ _id }, { $set: doc }, { upsert: true })`). */
  async schreibe(docs: IndexDoc[]): Promise<void> {
    for (let i = 0; i < docs.length; i += 200) {
      const werte = docs.slice(i, i + 200).map((d) => alsIndexZeile(this.libraryId, d))
      await this.db.insert(t).values(werte).onConflictDoUpdate({
        target: [t.libraryId, t.id],
        set: {
          kind: sql`excluded.kind`, fileId: sql`excluded.file_id`,
          daten: sql`${t.daten} || excluded.daten`,
          embedding: sql`coalesce(excluded.embedding, ${t.embedding})`,
          dimension: sql`coalesce(excluded.dimension, ${t.dimension})`,
        },
      })
    }
  }

  /** Neu anlegen; eine vorhandene Kennung ist ein Fehler (wie `insertMany`). */
  async fuegeEin(docs: IndexDoc[]): Promise<void> {
    if (docs.length === 0) return
    await this.db.insert(t).values(docs.map((d) => alsIndexZeile(this.libraryId, d)))
  }

  async loesche(filter: IndexFilter): Promise<number> {
    const z = await this.zeilen<{ id: string }>(sql`DELETE FROM ${t} WHERE ${this.wo(filter)} RETURNING ${t.id} AS id`)
    return z.length
  }
}

export function sqlIndex(db: Datenbank, libraryId: string): SqlIndex {
  if (!libraryId) throw new Error('Index: libraryId fehlt')
  return new SqlIndex(db, libraryId)
}
