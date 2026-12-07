/**
 * @fileoverview Twin-Index in PostgreSQL/PGlite (Welle P5). Schnittstelle in
 * `shadow-twin-speicher.ts`, Tabelle `shadow_twins` (eine fuer alle Libraries)
 * in `src/lib/db/schema/shadow-twins.ts`.
 *
 * Wie in MongoDB schreibt jeder Weg mit EINEM Ausdruck: Ein Artefakt wird an
 * seinem Ort im JSON von `artifacts` gesetzt, ohne die anderen Artefakte zu
 * lesen und zurueckzuschreiben — zwei gleichzeitige Laeufe auf derselben
 * Quelle ueberschreiben sich nicht. „Anlegen oder ersetzen" ist
 * `INSERT … ON CONFLICT (library_id, source_id) DO UPDATE`.
 *
 * Gewollte Abweichung: Das Ersetzen eines Bild-Fragments ist ein Ausdruck
 * statt zweier Schritte (`$pull`, dann `$push`).
 */

import 'server-only'
import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { shadowTwins as t } from '@/lib/db/schema'
import { sqlFindeFragment, sqlKorrekturKandidaten } from './shadow-twin-sql-abfragen'
import {
  alsTwin, artefaktPfad, jsonb, objektMitPfad, pfadLiteral, setzeAmPfad, mischeAmPfad, wieBson,
} from './shadow-twin-sql-hilfen'
import type { ShadowTwinSpeicher } from './shadow-twin-speicher'

const NEUER_SPIEGEL = { enabled: false, shadowTwinFolderId: null, lastSyncedAt: null }

export function sqlShadowTwins(db: Datenbank): ShadowTwinSpeicher {
  const twin = (libraryId: string, sourceId: string) => and(eq(t.libraryId, libraryId), eq(t.sourceId, sourceId))

  return {
    async lies(libraryId, sourceId) {
      const [z] = await db.select().from(t).where(twin(libraryId, sourceId))
      return z ? alsTwin(z) : null
    },
    async liesViele(libraryId, sourceIds) {
      if (sourceIds.length === 0) return []
      const zeilen = await db.select().from(t).where(and(eq(t.libraryId, libraryId), inArray(t.sourceId, sourceIds)))
      return zeilen.map(alsTwin)
    },
    async liesAlle(libraryId) {
      return (await db.select().from(t).where(eq(t.libraryId, libraryId)).orderBy(asc(t.createdAt), asc(t.sourceId))).map(alsTwin)
    },
    async liesMitTransformationen(libraryId) {
      const zeilen = await db.select().from(t)
        .where(and(eq(t.libraryId, libraryId), isNotNull(sql`${t.artifacts} -> 'transformation'`)))
        .orderBy(asc(t.createdAt), asc(t.sourceId))
      return zeilen.map(alsTwin)
    },
    async liesArtefaktMarkdown(libraryId, sourceId, key) {
      // Als Text: Markdown ist immer Text; fehlt es, liefert `#>>` NULL.
      const [z] = await db.select({ markdown: sql<string | null>`${t.artifacts} #>> ${pfadLiteral([...artefaktPfad(key), 'markdown'])}` })
        .from(t).where(twin(libraryId, sourceId))
      return z?.markdown ?? undefined
    },
    async schreibeArtefakt({ libraryId, sourceId, kopf, key, record, binaryFragments, jetzt }) {
      const pfad = artefaktPfad(key)
      const mitFragmenten = Array.isArray(binaryFragments) && binaryFragments.length > 0
      await db.insert(t).values({
        libraryId, sourceId, userEmail: kopf.userEmail, sourceName: kopf.sourceName, parentId: kopf.parentId,
        artifacts: wieBson(objektMitPfad(pfad, record)), binaryFragments: mitFragmenten ? wieBson(binaryFragments) : null,
        filesystemSync: NEUER_SPIEGEL, createdAt: jetzt, updatedAt: jetzt,
      }).onConflictDoUpdate({
        target: [t.libraryId, t.sourceId],
        set: {
          userEmail: kopf.userEmail, sourceName: kopf.sourceName, parentId: kopf.parentId, updatedAt: jetzt,
          artifacts: setzeAmPfad(sql`${t.artifacts}`, pfad, jsonb(record)),
          ...(mitFragmenten ? { binaryFragments: jsonb(binaryFragments) } : {}),
        },
      })
    },
    async aendereArtefaktText({ libraryId, sourceId, key, markdown, frontmatter, jetzt }) {
      await db.update(t).set({
        artifacts: mischeAmPfad(sql`${t.artifacts}`, artefaktPfad(key), jsonb({ markdown, frontmatter, updatedAt: jetzt })),
        updatedAt: jetzt,
      }).where(twin(libraryId, sourceId))
    },
    async entferneArtefakt(libraryId, sourceId, key, jetzt) {
      const pfad = pfadLiteral(artefaktPfad(key))
      const zeilen = await db.update(t).set({ artifacts: sql`${t.artifacts} #- ${pfad}`, updatedAt: jetzt })
        .where(and(twin(libraryId, sourceId), sql`${t.artifacts} #> ${pfad} IS NOT NULL`))
        .returning({ sourceId: t.sourceId })
      return zeilen.length > 0
    },
    async entferneArtefakte(libraryId, sourceId, keys, jetzt) {
      const ohne = keys.reduce((basis, key) => sql`(${basis} #- ${pfadLiteral(artefaktPfad(key))})`, sql`${t.artifacts}`)
      await db.update(t).set({ artifacts: ohne, updatedAt: jetzt }).where(twin(libraryId, sourceId))
    },
    async loesche(libraryId, sourceId) {
      await db.delete(t).where(twin(libraryId, sourceId))
    },
    async setzeQuellkennung(libraryId, sourceId, q, jetzt) {
      const zeilen = await db.update(t)
        .set({ sourceContentHash: q.sourceContentHash, sourceSize: q.sourceSize, sourceHashedAt: q.sourceHashedAt, updatedAt: jetzt })
        .where(twin(libraryId, sourceId)).returning({ sourceId: t.sourceId })
      return zeilen.length > 0
    },
    async ersetzeFragment(libraryId, sourceId, fragment, jetzt) {
      const ohneGleichen = sql`(SELECT coalesce(jsonb_agg(e.f ORDER BY e.n), '[]'::jsonb)
        FROM jsonb_array_elements(coalesce(${t.binaryFragments}, '[]'::jsonb)) WITH ORDINALITY AS e(f, n)
        WHERE (e.f -> 'name') IS DISTINCT FROM ${jsonb(fragment.name ?? null)})`
      await db.insert(t).values({
        libraryId, sourceId, artifacts: {}, binaryFragments: wieBson([fragment]), filesystemSync: NEUER_SPIEGEL,
        createdAt: jetzt, updatedAt: jetzt,
      }).onConflictDoUpdate({
        target: [t.libraryId, t.sourceId],
        set: { binaryFragments: sql`${ohneGleichen} || jsonb_build_array(${jsonb(fragment)})`, updatedAt: jetzt },
      })
    },
    findeFragment: (libraryId, suche) => sqlFindeFragment(db, libraryId, suche),
    korrekturKandidaten: (libraryId) => sqlKorrekturKandidaten(db, libraryId),
  }
}
