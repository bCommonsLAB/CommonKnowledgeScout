/**
 * @fileoverview Source-Comments Repository
 *
 * @description
 * Fassade der Domaene `source_comments` (Welle P3, Plan `library-lebenszyklus`
 * §11.7): Multi-User-Feedback-Kommentare pro Quelle. Die Daten liegen je nach
 * `KS_DB_MODE` in MongoDB oder PostgreSQL/PGlite; Schnittstelle in
 * `source-comments-speicher.ts`.
 *
 * Sichtbarkeit (Lese-Pfad):
 * - Member (Owner + aktive Co-Creator): alle Kommentare zur Quelle.
 * - Gast: ueber `onlyAuthorEmail` filtern -> nur eigene.
 *
 * Versionierung: Bei Edit kommt der bisherige `body` als Revision nach vorne
 * in `revisions` (neueste zuerst); `editedAt` wird gesetzt.
 *
 * Soft-Delete: `deletedAt` und `deletedBy` werden gesetzt; der Kommentar
 * bleibt erhalten, damit der Thread "Kommentar geloescht von X" anzeigen kann.
 *
 * Die Galerie-Stages (`buildCommentLookupStages`) liegen in
 * `source-comments-mongo.ts`; sie gehoeren zur Index-Abfrage (P6).
 *
 * @module repositories
 */

import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung';
import type { SourceComment, SourceCommentRevision } from '@/types/source-comment';
import { normalizeEmail } from '@/lib/auth/user-email';
import { mongoKommentare } from './source-comments-mongo';
import type { KommentareSpeicher } from './source-comments-speicher';
import { sqlKommentare } from './source-comments-sql';

/** Name der Mongo-Sammlung (Server-Werkzeuge: Instanzdaten, storage-remap). */
export { SOURCE_COMMENTS_COLLECTION } from './source-comments-mongo';

export class SourceCommentForbiddenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SourceCommentForbiddenError';
  }
}

export class SourceCommentNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SourceCommentNotFoundError';
  }
}

/** Speicher ohne Rechtepruefung; ausserhalb der Fassade nur fuer das Loeschen der Quelle. */
export function kommentare(): Promise<KommentareSpeicher> {
  return waehleUmsetzung({ mongodb: mongoKommentare, postgres: sqlKommentare });
}

/** Alle Kommentare einer Quelle (auch soft-geloeschte, fuer den Thread), aelteste zuerst. */
export async function listCommentsByFileId(
  libraryId: string,
  fileId: string,
  opts: { onlyAuthorEmail?: string } = {},
): Promise<SourceComment[]> {
  if (!libraryId || !fileId) {
    throw new Error('listCommentsByFileId: libraryId und fileId sind erforderlich');
  }
  const autor = opts.onlyAuthorEmail ? normalizeEmail(opts.onlyAuthorEmail) : undefined;
  return (await kommentare()).liste(libraryId, fileId, autor);
}

/** Anzahl nicht geloeschter Kommentare je fileId; jede angefragte fileId steht drin (0, wenn keiner). */
export async function getCommentCountsForLibrary(
  libraryId: string,
  fileIds: string[],
  opts: { onlyAuthorEmail?: string } = {},
): Promise<Record<string, number>> {
  if (!libraryId) throw new Error('getCommentCountsForLibrary: libraryId ist erforderlich');
  if (!fileIds || fileIds.length === 0) return {};
  const autor = opts.onlyAuthorEmail ? normalizeEmail(opts.onlyAuthorEmail) : undefined;
  const gezaehlt = await (await kommentare()).zahlen(libraryId, fileIds, autor);
  const result: Record<string, number> = {};
  for (const fid of fileIds) result[fid] = 0;
  return Object.assign(result, gezaehlt);
}

export async function getCommentById(commentId: string): Promise<SourceComment | null> {
  const speicher = await kommentare();
  if (!speicher.gueltigeKennung(commentId)) return null;
  return speicher.lesen(commentId);
}

export async function createComment(
  libraryId: string,
  fileId: string,
  authorEmail: string,
  body: string,
): Promise<SourceComment> {
  if (!libraryId || !fileId) throw new Error('createComment: libraryId und fileId sind erforderlich');
  const trimmed = (body ?? '').trim();
  if (!trimmed) throw new Error('createComment: body darf nicht leer sein');
  if (!authorEmail) throw new Error('createComment: authorEmail ist erforderlich');
  return (await kommentare()).anlegen({ libraryId, fileId, authorEmail: normalizeEmail(authorEmail), body: trimmed, createdAt: new Date() });
}

/** Liest den Kommentar fuer eine Aenderung; wirft, wenn es ihn in dieser Library nicht gibt. */
async function vorhandener(speicher: KommentareSpeicher, libraryId: string, commentId: string, aufruf: string): Promise<SourceComment> {
  const existing = speicher.gueltigeKennung(commentId) ? await speicher.lesen(commentId) : null;
  if (!existing || existing.libraryId !== libraryId) throw new SourceCommentNotFoundError(`${aufruf}: Kommentar ${commentId} nicht gefunden`);
  return existing;
}

/** Nur der Autor darf editieren; derselbe Text ist ein No-Op ohne Revision. */
export async function updateComment(
  libraryId: string,
  commentId: string,
  requesterEmail: string,
  body: string,
): Promise<SourceComment> {
  const speicher = await kommentare();
  if (!speicher.gueltigeKennung(commentId)) {
    throw new SourceCommentNotFoundError(`updateComment: Kommentar ${commentId} nicht gefunden`);
  }
  const trimmed = (body ?? '').trim();
  if (!trimmed) throw new Error('updateComment: body darf nicht leer sein');
  if (!requesterEmail) throw new Error('updateComment: requesterEmail ist erforderlich');

  const existing = await vorhandener(speicher, libraryId, commentId, 'updateComment');
  if (existing.deletedAt) {
    throw new SourceCommentForbiddenError('updateComment: Geloeschte Kommentare koennen nicht editiert werden');
  }
  const normalized = normalizeEmail(requesterEmail);
  if (normalizeEmail(existing.authorEmail) !== normalized) {
    throw new SourceCommentForbiddenError('updateComment: Nur der Author darf seinen Kommentar editieren');
  }
  if (existing.body === trimmed) return existing;

  const now = new Date();
  const revision: SourceCommentRevision = { body: existing.body, editedAt: now, editorEmail: normalized };
  const updated = await speicher.aendern(commentId, trimmed, now, revision);
  if (!updated) throw new SourceCommentNotFoundError(`updateComment: Kommentar ${commentId} verschwunden`);
  return updated;
}

/** Soft-Delete durch Autor oder Moderator; ein schon geloeschter Kommentar bleibt, wie er ist. */
export async function softDeleteComment(
  libraryId: string,
  commentId: string,
  requesterEmail: string,
  isModerator: boolean,
): Promise<SourceComment> {
  const speicher = await kommentare();
  if (!speicher.gueltigeKennung(commentId)) {
    throw new SourceCommentNotFoundError(`softDeleteComment: Kommentar ${commentId} nicht gefunden`);
  }
  if (!requesterEmail) throw new Error('softDeleteComment: requesterEmail ist erforderlich');

  const existing = await vorhandener(speicher, libraryId, commentId, 'softDeleteComment');
  if (existing.deletedAt) return existing;
  const normalized = normalizeEmail(requesterEmail);
  const isAuthor = normalizeEmail(existing.authorEmail) === normalized;
  if (!isAuthor && !isModerator) {
    throw new SourceCommentForbiddenError('softDeleteComment: Keine Berechtigung zum Loeschen');
  }
  const updated = await speicher.alsGeloeschtMarkieren(commentId, new Date(), normalized);
  if (!updated) throw new SourceCommentNotFoundError(`softDeleteComment: Kommentar ${commentId} verschwunden`);
  return updated;
}
