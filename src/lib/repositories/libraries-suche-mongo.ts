/**
 * @fileoverview Domaene `libraries` in MongoDB: Abfragen ueber alle Konten.
 *
 * Oeffentliche Libraries, Slug-Belegung und Library nach ID — jeweils ueber
 * `$unwind` des Arrays `libraries` aller Konto-Dokumente. Pipelines
 * unveraendert aus `LibraryService` (Naht, Stufe 3). Schnittstelle in
 * `libraries-speicher.ts`.
 */

import 'server-only'
import type { Library } from '@/types/library'
import { getLibrariesCollection } from './libraries-mongo'
import type { LibrarySuche, LibrarySucheSpeicher } from './libraries-speicher'

/**
 * Indizes fuer die Suche ueber oeffentliche Libraries; Fehler werden bewusst
 * geschluckt, weil die Abfragen auch ohne Index laufen (wie bisher).
 */
async function ensurePublicLibrariesIndexes(): Promise<void> {
  try {
    const collection = await getLibrariesCollection()
    await Promise.all([
      collection.createIndex(
        { 'libraries.config.publicPublishing.isPublic': 1 },
        { name: 'publicPublishing_isPublic', sparse: true },
      ),
      collection.createIndex(
        {
          'libraries.config.publicPublishing.isPublic': 1,
          'libraries.config.publicPublishing.slugName': 1,
        },
        { name: 'publicPublishing_isPublic_slugName', sparse: true },
      ),
      collection.createIndex(
        { 'libraries.config.publicPublishing.slugName': 1 },
        { name: 'publicPublishing_slugName', sparse: true },
      ),
      collection.createIndex({ 'libraries.id': 1 }, { name: 'libraries_id' }),
    ])
  } catch {
    // Indizes können bereits existieren; die Abfrage funktioniert auch ohne.
  }
}

/** `$match` der Suche; `mitIndizes` wie bisher je Abfrage (ID-Suche ohne). */
function bedingung(suche: LibrarySuche): { match: Record<string, unknown>; mitIndizes: boolean } {
  switch (suche.nach) {
    case 'id':
      return { match: { 'libraries.id': suche.libraryId }, mitIndizes: false }
    case 'oeffentlich-id':
      return { match: { 'libraries.id': suche.libraryId, 'libraries.config.publicPublishing.isPublic': true }, mitIndizes: true }
    case 'oeffentlich-slug':
      return {
        match: { 'libraries.config.publicPublishing.isPublic': true, 'libraries.config.publicPublishing.slugName': suche.slugName },
        mitIndizes: true,
      }
    case 'veroeffentlichungs-slug':
      return { match: { 'libraries.config.publicPublishing.slugName': suche.slugName }, mitIndizes: true }
    default: {
      const unbekannt: never = suche
      throw new Error(`Unbekannte Library-Suche: ${JSON.stringify(unbekannt)}`)
    }
  }
}

export function mongoLibrarySuche(): LibrarySucheSpeicher {
  return {
    async oeffentlicheLibraries() {
      const collection = await getLibrariesCollection()
      await ensurePublicLibrariesIndexes()
      const pipeline = [
        { $unwind: '$libraries' },
        {
          $match: {
            'libraries.config.publicPublishing.isPublic': true,
            // Flag: fehlend => true (Backwards-Compatibility)
            $or: [
              { 'libraries.config.publicPublishing.showOnHomepage': true },
              { 'libraries.config.publicPublishing.showOnHomepage': { $exists: false } },
            ],
            'libraries.config.publicPublishing.slugName': { $exists: true, $nin: [null, ''] },
          },
        },
        { $group: { _id: '$libraries.id', library: { $first: '$libraries' } } },
        { $replaceRoot: { newRoot: '$library' } },
      ]
      return collection.aggregate<Library>(pipeline).toArray()
    },
    async ersteLibrary(suche) {
      const { match, mitIndizes } = bedingung(suche)
      const collection = await getLibrariesCollection()
      if (mitIndizes) await ensurePublicLibrariesIndexes()
      const pipeline = [
        { $unwind: '$libraries' },
        { $match: match },
        { $limit: 1 },
        { $replaceRoot: { newRoot: '$libraries' } },
      ]
      const results = await collection.aggregate<Library>(pipeline).toArray()
      return results.length > 0 ? results[0] : null
    },
    async slugBelegung(slug) {
      const collection = await getLibrariesCollection()
      const pipeline = [
        { $unwind: '$libraries' },
        {
          $match: {
            $or: [
              { 'libraries.config.adresse.slug': slug },
              { 'libraries.config.adresse.frueher': slug },
              { 'libraries.config.publicPublishing.slugName': slug },
            ],
          },
        },
        { $project: { _id: 0, id: '$libraries.id', label: '$libraries.label' } },
      ]
      return collection.aggregate<{ id: string; label: string }>(pipeline).toArray()
    },
    async oeffentlicherSlugVergeben(slugName, ohneLibraryId) {
      const collection = await getLibrariesCollection()
      await ensurePublicLibrariesIndexes()
      const matchCondition: Record<string, unknown> = {
        'libraries.config.publicPublishing.isPublic': true,
        'libraries.config.publicPublishing.slugName': slugName,
      }
      if (ohneLibraryId) matchCondition['libraries.id'] = { $ne: ohneLibraryId }
      const results = await collection
        .aggregate([{ $unwind: '$libraries' }, { $match: matchCondition }, { $limit: 1 }])
        .toArray()
      return results.length > 0
    },
  }
}
