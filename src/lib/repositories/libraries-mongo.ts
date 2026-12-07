/**
 * @fileoverview Domaene `libraries` in MongoDB (Server), Konto-Zugriffe.
 * Schnittstelle in `libraries-speicher.ts`; Abfragen ueber alle Konten in
 * `libraries-suche-mongo.ts`.
 *
 * Struktur: ein Dokument je Konto `{ email, name, libraries: Library[],
 * lastUpdated }`. Abfragen unveraendert aus `LibraryService` (Naht, Stufe 3).
 */

import 'server-only'
import type { Collection } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'
import { buildCaseInsensitiveEmailRegex } from '@/lib/auth/user-email'
import type { LibraryKontenSpeicher, UserLibraries } from './libraries-speicher'

/** Name der Sammlung; `MONGODB_COLLECTION_NAME` wie bisher in `LibraryService`. */
export function getLibrariesCollectionName(): string {
  return process.env.MONGODB_COLLECTION_NAME || 'libraries'
}

export async function getLibrariesCollection(): Promise<Collection<UserLibraries>> {
  return getCollection<UserLibraries>(getLibrariesCollectionName())
}

/** Nur die Felder der Schnittstelle, ohne `_id` (Leitplanke 1: keine Treiber-Formen nach aussen). */
function alsKonto({ email, name, libraries, lastUpdated }: UserLibraries): UserLibraries {
  return { email, name, libraries, lastUpdated }
}

export function mongoLibraryKonten(): LibraryKontenSpeicher {
  return {
    async kontenZurEmail(normalizedEmail) {
      const collection = await getLibrariesCollection()
      const exakt = await collection.find({ email: normalizedEmail }).toArray()
      if (exakt && exakt.length > 0) return exakt.map(alsKonto)
      const ohneGrossKlein = await collection.find({ email: { $regex: buildCaseInsensitiveEmailRegex(normalizedEmail) } }).toArray()
      return ohneGrossKlein.map(alsKonto)
    },
    async kontoZurEmail(normalizedEmail) {
      const collection = await getLibrariesCollection()
      const konto =
        (await collection.findOne({ email: normalizedEmail })) ||
        (await collection.findOne({ email: { $regex: buildCaseInsensitiveEmailRegex(normalizedEmail) } }))
      return konto ? alsKonto(konto) : null
    },
    async kontoAendern(storedEmail, aenderung) {
      const collection = await getLibrariesCollection()
      const result = await collection.updateOne({ email: storedEmail }, { $set: aenderung })
      return result.acknowledged
    },
    async kontoAnlegen(konto) {
      const collection = await getLibrariesCollection()
      const result = await collection.insertOne(konto)
      return result.acknowledged
    },
    async favoritenSetzen(normalizedEmail, libraryId, favorites) {
      const collection = await getLibrariesCollection()
      // Positionaler Operator `$`: nur das erste passende Array-Element.
      const result = await collection.updateOne(
        { email: normalizedEmail, 'libraries.id': libraryId },
        { $set: { 'libraries.$.favorites': favorites, lastUpdated: new Date() } },
      )
      return result.modifiedCount > 0
    },
    async besitzerZurLibrary(libraryId) {
      const collection = await getLibrariesCollection()
      const row = await collection.findOne({ 'libraries.id': libraryId }, { projection: { email: 1 } })
      const email = typeof row?.email === 'string' ? row.email.trim() : ''
      return email || null
    },
  }
}
