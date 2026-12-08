/**
 * @fileoverview Kleine Repos des Twin-Index in PostgreSQL/PGlite (Welle P5):
 * Merker, Ort nach Umzug, Sammeldateien, Uebergabe, Suche, Familien-Seiten,
 * Transformationen einer Vorlage. Schnittstellen in `shadow-twin-speicher.ts`;
 * die MongoDB-Umsetzungen stehen in den Repos selbst.
 *
 * Sortiert wird nach Name bzw. Kennung in Byte-Reihenfolge (`COLLATE "C"`,
 * fehlende Namen zuerst) — wie MongoDB. Die Familien-Seite blaettert mit
 * `source_id > ab` in derselben Reihenfolge.
 */

import 'server-only'
import { and, asc, eq, gt, inArray, or, sql, type SQL } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { shadowTwins as t } from '@/lib/db/schema'
import type { ShadowTwinDocument } from './shadow-twin-repo'
import { OHNE_FRAGMENTE, alsTwin, alsZeile, pfadLiteral, wieBson, type TwinZeile } from './shadow-twin-sql-hilfen'
import type { ShadowTwinAbfragen, ShadowTwinPflege } from './shadow-twin-speicher'
import type { TransformationRoh } from './shadow-twin-transformationen'

const NEUER_SPIEGEL = { enabled: false, shadowTwinFolderId: null, lastSyncedAt: null }
const byteweise = (spalte: SQL | typeof t.sourceId) => sql`${spalte} COLLATE "C"`
const NACH_NAME = sql`${t.sourceName} COLLATE "C" ASC NULLS FIRST`

type Abfragen = Pick<ShadowTwinAbfragen, 'transformationenNachVorlage' | 'sammeldateienMitQuelle' | 'quellKandidaten' | 'familienSeite'>

export function sqlShadowTwinPflege(db: Datenbank): ShadowTwinPflege & Abfragen {
  const twin = (libraryId: string, sourceId: string) => and(eq(t.libraryId, libraryId), eq(t.sourceId, sourceId))
  const getroffen = (zeilen: unknown[]) => zeilen.length > 0

  return {
    async setzeCheckStand(libraryId, sourceId, checkStand) {
      await db.update(t).set({ checkStand: checkStand === null ? null : wieBson(checkStand) }).where(twin(libraryId, sourceId))
    },
    async gibtEs(libraryId, sourceId) {
      return getroffen(await db.select({ sourceId: t.sourceId }).from(t).where(twin(libraryId, sourceId)).limit(1))
    },
    async setzeOrt(libraryId, sourceId, ort, jetzt) {
      return getroffen(await db.update(t).set({
        sourceName: ort.sourceName, parentId: ort.parentId, updatedAt: jetzt,
        ...(ort.neueSourceId ? { sourceId: ort.neueSourceId } : {}),
      }).where(twin(libraryId, sourceId)).returning({ sourceId: t.sourceId }))
    },
    async setzeSammeldatei({ libraryId, sourceId, kopf, quellenIds, jetzt }) {
      const kopfFelder = { userEmail: kopf.userEmail, sourceName: kopf.sourceName, parentId: kopf.parentId, compositeSources: quellenIds, updatedAt: jetzt }
      await db.insert(t).values({ libraryId, sourceId, ...kopfFelder, artifacts: {}, filesystemSync: NEUER_SPIEGEL, createdAt: jetzt })
        .onConflictDoUpdate({ target: [t.libraryId, t.sourceId], set: kopfFelder })
    },
    async setzeQuellFrontmatter(libraryId, sourceId, wert, jetzt) {
      return getroffen(await db.update(t).set({ sourceFrontmatter: wieBson(wert), updatedAt: jetzt })
        .where(twin(libraryId, sourceId)).returning({ sourceId: t.sourceId }))
    },
    async legeAn(doc) {
      await db.insert(t).values(alsZeile(doc))
    },

    async transformationenNachVorlage({ libraryId, template, language, sourceIds }) {
      const pfad = ['transformation', template, language]
      const feld = (name: string) => sql<unknown>`${t.artifacts} #> ${pfadLiteral([...pfad, name])}`
      const zeilen = await db.select({
        sourceId: t.sourceId, sourceName: t.sourceName, parentId: t.parentId, sourceFrontmatter: t.sourceFrontmatter,
        frontmatter: feld('frontmatter'), updatedAt: feld('updatedAt'),
      }).from(t).where(and(
        eq(t.libraryId, libraryId), sql`${t.artifacts} #> ${pfadLiteral(pfad)} IS NOT NULL`,
        sourceIds ? inArray(t.sourceId, sourceIds) : undefined,
      )).orderBy(NACH_NAME)
      return zeilen as TransformationRoh[]
    },
    async sammeldateienMitQuelle(libraryId, sourceId) {
      const zeilen = await db.select().from(t)
        .where(and(eq(t.libraryId, libraryId), sql`${t.compositeSources} @> ARRAY[${sourceId}]::text[]`))
        .orderBy(NACH_NAME)
      return zeilen.map(alsTwin)
    },
    async quellKandidaten({ libraryId, hashes, namen, mitArtefakten, limit }) {
      const oder = or(
        hashes.length > 0 ? inArray(t.sourceContentHash, hashes) : undefined,
        namen.length > 0 ? inArray(t.sourceName, namen) : undefined,
      )
      const kopf = { sourceId: t.sourceId, sourceName: t.sourceName, parentId: t.parentId, sourceContentHash: t.sourceContentHash, sourceSize: t.sourceSize }
      const bedingung = and(eq(t.libraryId, libraryId), oder)
      const reihenfolge = [asc(t.createdAt), byteweise(t.sourceId)]
      if (mitArtefakten) return (await db.select().from(t).where(bedingung).orderBy(...reihenfolge).limit(limit)).map(alsTwin)
      const zeilen = await db.select(kopf).from(t).where(bedingung).orderBy(...reihenfolge).limit(limit)
      // Nur der Kopf, wie die Projektion in MongoDB (ohne libraryId).
      return zeilen.map((z) => {
        const doc = alsTwin(z as TwinZeile) as Partial<ShadowTwinDocument>
        delete doc.libraryId
        return doc as ShadowTwinDocument
      })
    },
    async familienSeite({ libraryId, sourceIds, ab, grenze }) {
      const zeilen = await db.select(OHNE_FRAGMENTE).from(t).where(and(
        eq(t.libraryId, libraryId),
        sourceIds ? inArray(t.sourceId, sourceIds) : undefined,
        ab !== undefined ? gt(byteweise(t.sourceId), ab) : undefined,
      )).orderBy(byteweise(t.sourceId)).limit(grenze)
      return zeilen.map((z) => alsTwin(z as TwinZeile))
    },
  }
}
