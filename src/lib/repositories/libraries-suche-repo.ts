/**
 * @fileoverview Abfragen über alle Konten der Sammlung `libraries`.
 *
 * @description
 * Öffentliche Libraries, Slug-Belegung und Library nach ID — jeweils über
 * `$unwind` des Arrays `libraries` aller Konto-Dokumente. Teil der Domäne P2
 * (`library-lebenszyklus.plan.md` §11), Pipelines unverändert aus
 * `LibraryService` übernommen. Konto-bezogene Zugriffe: `libraries-repo.ts`.
 */

import type { Library } from '@/types/library'
import { getLibrariesCollection } from './libraries-repo'

/**
 * Indizes für die Suche über öffentliche Libraries; Fehler werden bewusst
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

/** Erste Library, die auf die Bedingung passt (nach `$unwind`), oder null. */
async function ersteLibrary(match: Record<string, unknown>, mitIndizes: boolean): Promise<Library | null> {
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
}

/** Öffentliche Libraries mit Slug für die Startseite, je ID einmal. */
export async function findAllPublicLibraries(): Promise<Library[]> {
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
}

export async function findPublicLibraryById(libraryId: string): Promise<Library | null> {
  return ersteLibrary(
    { 'libraries.id': libraryId, 'libraries.config.publicPublishing.isPublic': true },
    true,
  )
}

export async function findPublicLibraryBySlug(slugName: string): Promise<Library | null> {
  return ersteLibrary(
    { 'libraries.config.publicPublishing.isPublic': true, 'libraries.config.publicPublishing.slugName': slugName },
    true,
  )
}

/** Library nach Veröffentlichungs-Slug, ohne isPublic-Filter. */
export async function findLibraryByPublishingSlug(slugName: string): Promise<Library | null> {
  return ersteLibrary({ 'libraries.config.publicPublishing.slugName': slugName }, true)
}

/** Library nach ID über alle Konten (owner-unabhängig). */
export async function findLibraryById(libraryId: string): Promise<Library | null> {
  return ersteLibrary({ 'libraries.id': libraryId }, false)
}

/** Wer trägt diesen Slug als Adress-, früheren Adress- oder Veröffentlichungs-Slug? */
export async function findSlugOccupancy(slug: string): Promise<Array<{ id: string; label: string }>> {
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
}

/** Ist der Slug von einer öffentlichen Library belegt (optional ohne die genannte)? */
export async function isPublicSlugTaken(slugName: string, excludeLibraryId?: string): Promise<boolean> {
  const collection = await getLibrariesCollection()
  await ensurePublicLibrariesIndexes()
  const matchCondition: Record<string, unknown> = {
    'libraries.config.publicPublishing.isPublic': true,
    'libraries.config.publicPublishing.slugName': slugName,
  }
  if (excludeLibraryId) matchCondition['libraries.id'] = { $ne: excludeLibraryId }
  const results = await collection
    .aggregate([{ $unwind: '$libraries' }, { $match: matchCondition }, { $limit: 1 }])
    .toArray()
  return results.length > 0
}
