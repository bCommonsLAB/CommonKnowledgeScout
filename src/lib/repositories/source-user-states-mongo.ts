/**
 * @fileoverview Domaene `source_user_states` (Sterne) in MongoDB (Server), Welle P3.
 *
 * Schnittstelle in `source-user-states-speicher.ts`, Fassade
 * `source-user-states-repo.ts`. Abfragen unveraendert aus dem frueheren Repo.
 *
 * Dazu die Aggregation-Stages der Galerie-Abfrage (`buildFavoriteLookupStages`):
 * Sie haengen sich an die Abfrage der Index-Sammlung (`vector-repo`, Domaene
 * P6) und bleiben MongoDB-Form. Die SQL-Galerie baut P6 aus `sterneJeQuelle`
 * bzw. einem Join auf die Tabelle `source_user_states`.
 */

import 'server-only'
import { getCollection } from '@/lib/mongodb-service';
import type { Collection, Document } from 'mongodb';
import type { SourceUserState } from '@/types/source-user-state';
import { normalizeEmail } from '@/lib/auth/user-email';
import type { SterneSpeicher } from './source-user-states-speicher';

const COLLECTION_NAME = 'source_user_states';

/** Externer Name der `source_user_states`-Collection fuer $lookup-Stages. */
export const SOURCE_USER_STATES_COLLECTION = COLLECTION_NAME;

/** Liefert die Collection und sorgt einmalig fuer die Indizes. */
async function getStatesCollection(): Promise<Collection<SourceUserState>> {
  const col = await getCollection<SourceUserState>(COLLECTION_NAME);
  try {
    await Promise.all([
      col.createIndex(
        { libraryId: 1, fileId: 1, userEmail: 1 },
        { unique: true, name: 'library_file_user_unique' },
      ),
      col.createIndex(
        { libraryId: 1, fileId: 1, state: 1 },
        { name: 'library_file_state' },
      ),
      col.createIndex(
        { libraryId: 1, userEmail: 1, state: 1 },
        { name: 'library_user_state' },
      ),
    ]);
  } catch (err) {
    // Indizes existieren bereits ist okay - alles andere explizit loggen.
    console.warn('[source-user-states-repo] Index-Setup uebersprungen:', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
  return col;
}

export function mongoSterne(): SterneSpeicher {
  return {
    async eigeneZustaende(libraryId, userEmail) {
      const col = await getStatesCollection();
      const docs = await col
        .find({ libraryId, userEmail }, { projection: { fileId: 1, state: 1, _id: 0 } })
        .toArray();
      return docs.map((d) => ({ fileId: d.fileId, state: d.state }));
    },
    async zustandSetzen(libraryId, fileId, userEmail, state, jetzt, userDisplayName) {
      const col = await getStatesCollection();
      const setFields: Partial<SourceUserState> = { state, updatedAt: jetzt };
      if (userDisplayName) setFields.userDisplayName = userDisplayName;
      await col.updateOne(
        { libraryId, fileId, userEmail },
        {
          $set: setFields,
          $setOnInsert: { libraryId, fileId, userEmail, createdAt: jetzt },
        },
        { upsert: true },
      );
    },
    async zustandLoeschen(libraryId, fileId, userEmail) {
      const col = await getStatesCollection();
      await col.deleteOne({ libraryId, fileId, userEmail });
    },
    async anzeigenameNachziehen(libraryId, userEmail, userDisplayName) {
      const col = await getStatesCollection();
      await col.updateMany({ libraryId, userEmail }, { $set: { userDisplayName } });
    },
    async sterneJeQuelle(libraryId, fileIds) {
      const col = await getStatesCollection();
      const docs = await col
        .find(
          { libraryId, fileId: { $in: fileIds }, state: 'favorite' },
          { projection: { fileId: 1, userEmail: 1, userDisplayName: 1, _id: 0 } },
        )
        .toArray();
      return docs.map((d) => ({ fileId: d.fileId, userEmail: d.userEmail, userDisplayName: d.userDisplayName }));
    },
    async quellenMitMindestSternen(libraryId, k) {
      const col = await getStatesCollection();
      const rows = await col
        .aggregate<{ _id: string; n: number }>([
          { $match: { libraryId, state: 'favorite' } },
          { $group: { _id: '$fileId', n: { $sum: 1 } } },
          { $match: { n: { $gte: k } } },
          { $project: { _id: 1 } },
        ])
        .toArray();
      return rows.map((r) => r._id).filter((id): id is string => typeof id === 'string' && id.length > 0);
    },
    async anzahlZuQuellen(libraryId, fileIds) {
      return (await getStatesCollection()).countDocuments({ libraryId, fileId: { $in: fileIds } });
    },
    async loescheZuQuellen(libraryId, fileIds) {
      return (await (await getStatesCollection()).deleteMany({ libraryId, fileId: { $in: fileIds } })).deletedCount;
    },
  };
}

/**
 * Liefert MongoDB-Aggregation-Stages, die `favoriteCount`,
 * `favoriteVoters` und `isFavorite` an Dokumente anhaengen. Wird von
 * `findDocs`/`findDocsGrouped` im `vector-repo` verwendet, damit
 * Galerie-Karten die Sternchen-Daten direkt aus dem gleichen
 * Round-Trip bekommen.
 *
 * Voraussetzung: Das eingehende Dokument hat ein `fileId`-Feld; wir
 * matchen `source_user_states.fileId === doc.fileId` plus die
 * gegebene `libraryId` und `state === 'favorite'`.
 *
 * `userEmail` wird auf `normalizeEmail` gebracht. Bei einem leeren
 * Wert (anonym oder Nicht-Member) liefert die Funktion bewusst leere
 * Stages zurueck - so verhindern wir, dass Voter-Listen ohne
 * Berechtigung mit der Antwort gehen (Datenschutz).
 */
export function buildFavoriteLookupStages(
  libraryId: string,
  userEmail: string | null | undefined,
): Document[] {
  if (!libraryId) {
    throw new Error('buildFavoriteLookupStages: libraryId ist erforderlich');
  }
  const normalized = userEmail ? normalizeEmail(userEmail) : '';
  if (!normalized) return [];
  return [
    {
      $lookup: {
        from: SOURCE_USER_STATES_COLLECTION,
        let: { fid: '$fileId' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ['$libraryId', libraryId] },
                  { $eq: ['$fileId', '$$fid'] },
                  { $eq: ['$state', 'favorite'] },
                ],
              },
            },
          },
          { $project: { _id: 0, userEmail: 1, userDisplayName: 1 } },
        ],
        as: '__favorites',
      },
    },
    {
      $addFields: {
        favoriteCount: { $size: '$__favorites' },
        favoriteVoters: {
          $map: {
            input: '$__favorites',
            as: 'v',
            in: {
              email: '$$v.userEmail',
              // Fallback auf E-Mail-Prefix bei alten Eintraegen ohne Display-Name.
              name: {
                $let: {
                  vars: {
                    rawName: { $ifNull: ['$$v.userDisplayName', ''] },
                    email: '$$v.userEmail',
                  },
                  in: {
                    $cond: [
                      { $gt: [{ $strLenCP: '$$rawName' }, 0] },
                      '$$rawName',
                      {
                        $cond: [
                          { $gt: [{ $indexOfCP: ['$$email', '@'] }, 0] },
                          { $substrCP: ['$$email', 0, { $indexOfCP: ['$$email', '@'] }] },
                          '$$email',
                        ],
                      },
                    ],
                  },
                },
              },
            },
          },
        },
        isFavorite: { $in: [normalized, '$__favorites.userEmail'] },
      },
    },
    { $project: { __favorites: 0 } },
  ];
}
