/**
 * @fileoverview Domaene `source_comments` in MongoDB (Server), Welle P3.
 *
 * Schnittstelle in `source-comments-speicher.ts`, Fassade
 * `source-comments-repo.ts` (Pruefungen, Autor-Rechte, Revisionen). Abfragen
 * unveraendert aus dem frueheren Repo; Kennung ist die `_id` als Hex-Text.
 *
 * Dazu die Galerie-Stages (`buildCommentLookupStages`): Sie haengen sich an die
 * Index-Abfrage (`vector-repo`, P6) und bleiben MongoDB-Form.
 */

import 'server-only'
import { getCollection } from '@/lib/mongodb-service';
import { ObjectId, type Collection, type Document, type WithId } from 'mongodb';
import type { SourceComment, SourceCommentRevision } from '@/types/source-comment';
import { normalizeEmail } from '@/lib/auth/user-email';
import type { KommentareSpeicher } from './source-comments-speicher';

const COLLECTION_NAME = 'source_comments';

/** Externer Name der `source_comments`-Collection fuer $lookup-Stages. */
export const SOURCE_COMMENTS_COLLECTION = COLLECTION_NAME;

interface SourceCommentDoc {
  libraryId: string;
  fileId: string;
  authorEmail: string;
  body: string;
  revisions: SourceCommentRevision[];
  createdAt: Date;
  editedAt?: Date;
  deletedAt?: Date;
  deletedBy?: string;
}

async function getCommentsCollection(): Promise<Collection<SourceCommentDoc>> {
  const col = await getCollection<SourceCommentDoc>(COLLECTION_NAME);
  try {
    await Promise.all([
      col.createIndex(
        { libraryId: 1, fileId: 1, createdAt: 1 },
        { name: 'library_file_created' },
      ),
      col.createIndex(
        { libraryId: 1, authorEmail: 1, createdAt: 1 },
        { name: 'library_author_created' },
      ),
    ]);
  } catch (err) {
    console.warn('[source-comments-repo] Index-Setup uebersprungen:', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
  return col;
}

function toPublic(doc: WithId<SourceCommentDoc>): SourceComment {
  return {
    id: doc._id.toHexString(),
    libraryId: doc.libraryId,
    fileId: doc.fileId,
    authorEmail: doc.authorEmail,
    body: doc.body,
    revisions: doc.revisions ?? [],
    createdAt: doc.createdAt,
    editedAt: doc.editedAt,
    deletedAt: doc.deletedAt,
    deletedBy: doc.deletedBy,
  };
}

export function mongoKommentare(): KommentareSpeicher {
  return {
    gueltigeKennung: (commentId) => ObjectId.isValid(commentId),
    async liste(libraryId, fileId, authorEmail) {
      const col = await getCommentsCollection();
      const filter: Record<string, unknown> = { libraryId, fileId };
      if (authorEmail) filter.authorEmail = authorEmail;
      const docs = await col.find(filter).sort({ createdAt: 1 }).toArray();
      return docs.map(toPublic);
    },
    async zahlen(libraryId, fileIds, authorEmail) {
      const match: Record<string, unknown> = { libraryId, fileId: { $in: fileIds }, deletedAt: { $exists: false } };
      if (authorEmail) match.authorEmail = authorEmail;
      const col = await getCommentsCollection();
      const cursor = col.aggregate<{ _id: string; count: number }>([
        { $match: match },
        { $group: { _id: '$fileId', count: { $sum: 1 } } },
      ]);
      const result: Record<string, number> = {};
      for await (const row of cursor) result[row._id] = row.count;
      return result;
    },
    async lesen(commentId) {
      const col = await getCommentsCollection();
      const doc = await col.findOne({ _id: new ObjectId(commentId) });
      return doc ? toPublic(doc) : null;
    },
    async anlegen(kommentar) {
      const col = await getCommentsCollection();
      const doc: SourceCommentDoc = { ...kommentar, revisions: [] };
      const res = await col.insertOne(doc);
      return toPublic({ ...doc, _id: res.insertedId });
    },
    async aendern(commentId, body, editedAt, revision) {
      const col = await getCommentsCollection();
      const updated = await col.findOneAndUpdate(
        { _id: new ObjectId(commentId) },
        {
          $set: { body, editedAt },
          $push: { revisions: { $each: [revision], $position: 0 } },
        },
        { returnDocument: 'after' },
      );
      return updated ? toPublic(updated) : null;
    },
    async alsGeloeschtMarkieren(commentId, deletedAt, deletedBy) {
      const col = await getCommentsCollection();
      const updated = await col.findOneAndUpdate(
        { _id: new ObjectId(commentId) },
        { $set: { deletedAt, deletedBy } },
        { returnDocument: 'after' },
      );
      return updated ? toPublic(updated) : null;
    },
    async anzahlZuQuellen(libraryId, fileIds) {
      return (await getCommentsCollection()).countDocuments({ libraryId, fileId: { $in: fileIds } });
    },
    async loescheZuQuellen(libraryId, fileIds) {
      return (await (await getCommentsCollection()).deleteMany({ libraryId, fileId: { $in: fileIds } })).deletedCount;
    },
  };
}

/**
 * Liefert MongoDB-Aggregation-Stages, die `commentCount` (Anzahl nicht
 * soft-geloeschter Kommentare) an Dokumente anhaengen. Wird von
 * `findDocs`/`findDocsGrouped` im `vector-repo` parallel zum Sterne-Lookup
 * verwendet, damit Galerie-Karten die Kommentar-Anzahl direkt aus dem
 * gleichen Round-Trip bekommen.
 *
 * Member-only (analog `buildFavoriteLookupStages`): bei leerem `userEmail`
 * liefert die Funktion bewusst leere Stages -> Gaeste/Anonyme bekommen
 * keinen `commentCount` und damit kein Badge. Member sehen die Gesamtzahl
 * aller (nicht geloeschten) Kommentare, nicht nur eigene.
 */
export function buildCommentLookupStages(
  libraryId: string,
  userEmail: string | null | undefined,
): Document[] {
  if (!libraryId) {
    throw new Error('buildCommentLookupStages: libraryId ist erforderlich');
  }
  const normalized = userEmail ? normalizeEmail(userEmail) : '';
  if (!normalized) return [];
  return [
    {
      $lookup: {
        from: SOURCE_COMMENTS_COLLECTION,
        let: { fid: '$fileId' },
        pipeline: [
          {
            $match: {
              deletedAt: { $exists: false },
              $expr: {
                $and: [
                  { $eq: ['$libraryId', libraryId] },
                  { $eq: ['$fileId', '$$fid'] },
                ],
              },
            },
          },
          { $count: 'n' },
        ],
        as: '__comments',
      },
    },
    {
      $addFields: {
        commentCount: { $ifNull: [{ $arrayElemAt: ['$__comments.n', 0] }, 0] },
      },
    },
    { $project: { __comments: 0 } },
  ];
}
