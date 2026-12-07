/**
 * @fileoverview Lesewege des Twin-Index in PostgreSQL/PGlite (Welle P5), die
 * in MongoDB Aggregationen sind: Fragment-Suche, Korrektur-Kandidaten,
 * Index-Vermerke, Transformationen einer Vorlage, Bestand und Umfang.
 *
 * Wie dort rechnet die Datenbank und liefert kein Markdown. `jsonb_each` ueber
 * einen Eintrag, der kein Objekt ist, wirft — wie `$objectToArray`.
 */

import 'server-only'
import { sql, type SQL } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { shadowTwins as t } from '@/lib/db/schema'
import type { KorrekturRohZeile } from './shadow-twin-repo'
import type { ShadowTwinAbfragen } from './shadow-twin-speicher'
import { zeilenAus } from './sql-zeilen'

/** `$ifNull: ['$artifacts.transformation', {}]` */
const TRANSFORMATIONEN = sql`(CASE WHEN ${t.artifacts} -> 'transformation' IS NULL OR ${t.artifacts} -> 'transformation' = 'null'::jsonb
  THEN '{}'::jsonb ELSE ${t.artifacts} -> 'transformation' END)`

/** `$cond: [{ $eq: [{ $type: x }, 'object'] }, x, {}]` */
const alsObjekt = (x: SQL) => sql`(CASE WHEN jsonb_typeof(${x}) = 'object' THEN ${x} ELSE '{}'::jsonb END)`

/** Wie `sourceId: { $in: [...] }`; eine leere Liste trifft nichts. */
const nurQuellen = (sourceIds?: readonly string[] | null) =>
  !sourceIds ? sql`` : sourceIds.length === 0 ? sql` AND false`
    : sql` AND ${t.sourceId} IN (${sql.join(sourceIds.map((id) => sql`${id}`), sql`, `)})`

/** Reihenfolge der natuerlichen Ablage in MongoDB (nach Anlage). */
const NACH_ANLAGE = sql`${t.createdAt}, ${t.sourceId} COLLATE "C"`

export async function sqlFindeFragment(db: Datenbank, libraryId: string, suche: { name: string; hash?: string }) {
  const gleich = (feld: string, wert: string) => sql`lower(e.f ->> ${feld}::text) = lower(${wert})`
  const zeilen = zeilenAus<{ fragment: Record<string, unknown> }>(await db.execute(sql`
    SELECT e.f AS fragment
    FROM ${t}, jsonb_array_elements(CASE WHEN jsonb_typeof(${t.binaryFragments}) = 'array' THEN ${t.binaryFragments} ELSE '[]'::jsonb END)
      WITH ORDINALITY AS e(f, n)
    WHERE ${t.libraryId} = ${libraryId}
      AND (${gleich('name', suche.name)} OR ${gleich('originalName', suche.name)}${suche.hash ? sql` OR ${gleich('hash', suche.hash)}` : sql``})
    ORDER BY ${NACH_ANLAGE}, e.n
    LIMIT 1`))
  return zeilen[0]?.fragment ?? null
}

export async function sqlKorrekturKandidaten(db: Datenbank, libraryId: string): Promise<KorrekturRohZeile[]> {
  const sprache = sql`CASE WHEN l.value ? 'frontmatter' THEN jsonb_build_object('sprache', l.key, 'frontmatter', l.value -> 'frontmatter')
    ELSE jsonb_build_object('sprache', l.key) END`
  const zeilen = zeilenAus<KorrekturRohZeile & { transkript: Record<string, unknown> | null }>(await db.execute(sql`
    SELECT * FROM (
      SELECT ${t.sourceId} AS "sourceId", ${t.sourceName} AS "sourceName", ${t.parentId} AS "parentId",
        ${t.artifacts} #> '{transcript,frontmatter}' AS transkript,
        (SELECT coalesce(jsonb_agg(jsonb_build_object('template', v.key, 'sprachen',
            (SELECT coalesce(jsonb_agg(${sprache}), '[]'::jsonb) FROM jsonb_each(v.value) AS l))), '[]'::jsonb)
          FROM jsonb_each(${TRANSFORMATIONEN}) AS v) AS transformationen,
        ${t.createdAt} AS angelegt
      FROM ${t} WHERE ${t.libraryId} = ${libraryId}
    ) AS k
    WHERE jsonb_typeof(k.transkript -> 'korrektur_auftrag') = 'string'
      OR jsonb_path_exists(k.transformationen, '$[*].sprachen[*].frontmatter.korrektur_auftrag ? (@.type() == "string")')
    ORDER BY k.angelegt, k."sourceId" COLLATE "C"`))
  return zeilen.map(({ sourceId, sourceName, parentId, transkript, transformationen }) => ({
    sourceId, sourceName, parentId, ...(transkript !== null ? { transkript } : {}), transformationen,
  }))
}

export function sqlShadowTwinZaehlungen(db: Datenbank): Pick<ShadowTwinAbfragen, 'indexVermerke' | 'bestand' | 'umfang'> {
  const sprachenJeVorlage = sql`jsonb_each(${TRANSFORMATIONEN}) AS v, jsonb_each(v.value) AS l`
  return {
    async indexVermerke(libraryId, sourceIds) {
      return zeilenAus(await db.execute(sql`
        SELECT ${t.sourceId} AS "sourceId", ${t.sourceName} AS "sourceName", v.key AS vorlage, l.key AS sprache
        FROM ${t}, ${sprachenJeVorlage}
        WHERE ${t.libraryId} = ${libraryId}${nurQuellen(sourceIds)} AND l.value #> '{frontmatter,indexed}' = 'true'::jsonb
        ORDER BY ${NACH_ANLAGE}, v.key, l.key`))
    },
    async bestand(libraryId) {
      const jeSprache = sql`jsonb_each(${alsObjekt(sql`${t.artifacts} -> 'transformation'`)}) AS v, jsonb_each(${alsObjekt(sql`v.value`)}) AS l`
      return zeilenAus(await db.execute(sql`
        SELECT ${t.sourceId} AS "sourceId", ${t.sourceName} AS "sourceName",
          coalesce(jsonb_typeof(${t.artifacts} -> 'transcript') = 'object', false) AS "hatTranskript",
          (SELECT count(*)::float8 FROM ${jeSprache}) AS transformationen,
          (SELECT max((f ->> 'pageNumber')::float8) FROM jsonb_array_elements(
              CASE WHEN jsonb_typeof(${t.binaryFragments}) = 'array' THEN ${t.binaryFragments} ELSE '[]'::jsonb END) AS f
            WHERE jsonb_typeof(f -> 'pageNumber') = 'number') AS seiten,
          (SELECT max((l.value #>> '{frontmatter,pages}')::float8) FROM ${jeSprache}
            WHERE jsonb_typeof(l.value #> '{frontmatter,pages}') = 'number') AS "seitenTransformation",
          ${t.artifacts} #> '{transcript,frontmatter,audio_duration}' AS "audioDauer",
          ${t.artifacts} #> '{transcript,frontmatter,video_duration}' AS "videoDauer"
        FROM ${t} WHERE ${t.libraryId} = ${libraryId}
        ORDER BY ${NACH_ANLAGE}`))
    },
    async umfang(libraryId, sourceIds) {
      const alsText = sql`jsonb_typeof(${t.artifacts} #> '{transcript,markdown}') = 'string'`
      const jeSprache = sql`jsonb_each(${alsObjekt(sql`${t.artifacts} -> 'transformation'`)}) AS v, jsonb_each(${alsObjekt(sql`v.value`)}) AS l`
      return zeilenAus(await db.execute(sql`
        SELECT ${t.sourceId} AS "sourceId", ${t.sourceName} AS "sourceName",
          CASE WHEN ${alsText} THEN char_length(${t.artifacts} #>> '{transcript,markdown}')::float8 END AS "transkriptZeichen",
          coalesce(jsonb_typeof(${t.artifacts} -> 'transcript') = 'object' AND NOT coalesce(${alsText}, false), false) AS "transkriptAlterAufbau",
          coalesce(cardinality(${t.compositeSources}), 0) > 0 AS sammeldatei,
          (SELECT coalesce(jsonb_agg(l.value #> '{frontmatter,llm_model}'), '[]'::jsonb) FROM ${jeSprache}) AS modelle
        FROM ${t} WHERE ${t.libraryId} = ${libraryId}${nurQuellen(sourceIds)}
        ORDER BY ${NACH_ANLAGE}`))
    },
  }
}
