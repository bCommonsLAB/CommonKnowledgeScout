/**
 * @fileoverview Domaene `source_comments` in PostgreSQL/PGlite, Welle P3.
 * Schnittstelle in `source-comments-speicher.ts`, Tabelle in
 * `src/lib/db/schema/sterne-kommentare.ts`.
 *
 * Kennungen sind 24 Hex-Zeichen wie eine ObjectId, damit Routen und Oberflaeche
 * beide Formen gleich behandeln. Revisionen liegen als JSON (Zeit als ISO-Text)
 * und kommen mit `Date` zurueck.
 */

import 'server-only'
import { randomBytes } from 'node:crypto'
import { and, asc, count, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { sourceComments } from '@/lib/db/schema'
import type { SourceComment, SourceCommentRevision } from '@/types/source-comment'
import type { KommentareSpeicher } from './source-comments-speicher'

type Zeile = typeof sourceComments.$inferSelect
interface RevisionJson { body: string; editedAt: string; editorEmail: string }

const KENNUNG = /^[0-9a-f]{24}$/

function alsKommentar(z: Zeile): SourceComment {
  const revisions = (z.revisions as RevisionJson[]).map((r) => ({ ...r, editedAt: new Date(r.editedAt) }))
  return {
    id: z.id, libraryId: z.libraryId, fileId: z.fileId, authorEmail: z.authorEmail, body: z.body, revisions,
    createdAt: z.createdAt, editedAt: z.editedAt ?? undefined, deletedAt: z.deletedAt ?? undefined, deletedBy: z.deletedBy ?? undefined,
  }
}

export function sqlKommentare(db: Datenbank): KommentareSpeicher {
  const t = sourceComments
  return {
    gueltigeKennung: (commentId) => KENNUNG.test(commentId),
    async liste(libraryId, fileId, authorEmail) {
      const bedingung = and(eq(t.libraryId, libraryId), eq(t.fileId, fileId), authorEmail ? eq(t.authorEmail, authorEmail) : undefined)
      const zeilen = await db.select().from(t).where(bedingung).orderBy(asc(t.createdAt), asc(t.id))
      return zeilen.map(alsKommentar)
    },
    async zahlen(libraryId, fileIds, authorEmail) {
      const zeilen = await db.select({ fileId: t.fileId, anzahl: count() }).from(t)
        .where(and(eq(t.libraryId, libraryId), inArray(t.fileId, fileIds), isNull(t.deletedAt), authorEmail ? eq(t.authorEmail, authorEmail) : undefined))
        .groupBy(t.fileId)
      return Object.fromEntries(zeilen.map((z) => [z.fileId, z.anzahl]))
    },
    async lesen(commentId) {
      const [z] = await db.select().from(t).where(eq(t.id, commentId))
      return z ? alsKommentar(z) : null
    },
    async anlegen(kommentar) {
      const [z] = await db.insert(t).values({ ...kommentar, id: randomBytes(12).toString('hex'), revisions: [] }).returning()
      return alsKommentar(z)
    },
    async aendern(commentId, body, editedAt, revision: SourceCommentRevision) {
      const neu = JSON.stringify([{ ...revision, editedAt: revision.editedAt.toISOString() }])
      const [z] = await db.update(t)
        .set({ body, editedAt, revisions: sql`${neu}::jsonb || ${t.revisions}` })
        .where(eq(t.id, commentId)).returning()
      return z ? alsKommentar(z) : null
    },
    async alsGeloeschtMarkieren(commentId, deletedAt, deletedBy) {
      const [z] = await db.update(t).set({ deletedAt, deletedBy }).where(eq(t.id, commentId)).returning()
      return z ? alsKommentar(z) : null
    },
    async anzahlZuQuellen(libraryId, fileIds) {
      return db.$count(t, and(eq(t.libraryId, libraryId), inArray(t.fileId, fileIds)))
    },
    async loescheZuQuellen(libraryId, fileIds) {
      return (await db.delete(t).where(and(eq(t.libraryId, libraryId), inArray(t.fileId, fileIds))).returning({ fileId: t.fileId })).length
    },
  }
}
