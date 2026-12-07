/**
 * @fileoverview Sterne-ZAHL ohne Namen (ADR 0012, Fokus aus Sternen)
 *
 * @description
 * `buildFavoriteLookupStages` (source-user-states-mongo.ts) haengt Zahl,
 * Voter-Namen und `isFavorite` an und liefert fuer Nicht-Mitglieder bewusst
 * NICHTS. Mit dem Library-Schalter `publicPublishing.starCountsPublic` soll
 * die Zahl der Sterne oeffentlich werden, die Namen nicht. Dafuer gibt es
 * hier Stages, die nur `favoriteCount` berechnen, und die Auswahl, welche
 * Stages ein Aufruf bekommt. Die Stages sind MongoDB-Form und haengen sich an
 * die Index-Abfrage (P6); die fileId-Liste fuer `starred=<k>` kommt aus der Fassade.
 *
 * @module repositories
 */

import 'server-only'
import type { Document } from 'mongodb'
import {
  SOURCE_USER_STATES_COLLECTION,
  buildFavoriteLookupStages,
} from './source-user-states-mongo'

/** Liegt seit Welle P3 hinter der Schnittstelle (MongoDB oder SQL), Fassade `source-user-states-repo`. */
export { fileIdsMitMindestSternen } from './source-user-states-repo'

/**
 * Aggregation-Stages, die NUR `favoriteCount` an Meta-Dokumente haengen —
 * keine Voter-Liste, kein `isFavorite`. Fuer anonyme Leser bei aktivem
 * Schalter.
 */
export function buildFavoriteCountStages(libraryId: string): Document[] {
  if (!libraryId) {
    throw new Error('buildFavoriteCountStages: libraryId ist erforderlich')
  }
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
          { $count: 'n' },
        ],
        as: '__sterne',
      },
    },
    {
      $addFields: {
        favoriteCount: { $ifNull: [{ $arrayElemAt: ['$__sterne.n', 0] }, 0] },
      },
    },
    { $project: { __sterne: 0 } },
  ]
}

export interface SterneStagesAuswahl {
  libraryId: string
  /** E-Mail eines MITGLIEDS; leer oder undefined fuer alle anderen. */
  userEmail?: string | null
  /** `publicPublishing.starCountsPublic` der Library. */
  starCountsPublic?: boolean
}

/**
 * Welche Sterne-Stages ein Lese-Aufruf bekommt:
 * - Mitglied (userEmail gesetzt): Zahl, Namen und `isFavorite` wie bisher.
 * - Kein Mitglied, Schalter an: nur die Zahl.
 * - Sonst: keine Stages — die Karten tragen dann keine Sterne-Felder.
 */
export function waehleSterneStages(auswahl: SterneStagesAuswahl): Document[] {
  if (auswahl.userEmail) {
    return buildFavoriteLookupStages(auswahl.libraryId, auswahl.userEmail)
  }
  if (auswahl.starCountsPublic === true) {
    return buildFavoriteCountStages(auswahl.libraryId)
  }
  return []
}
