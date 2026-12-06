/**
 * @fileoverview Repository der Sammlung `libraries` (Konten mit ihren Libraries).
 *
 * @description
 * Einzige Stelle, an der die Library-Konfigurationen gelesen und geschrieben
 * werden (Domäne P2, `library-lebenszyklus.plan.md` §11). Struktur in MongoDB:
 * ein Dokument je Konto `{ email, name, libraries: Library[], lastUpdated }`.
 * Die Abfragen über alle Konten (öffentliche Libraries, Slugs, Library nach
 * ID) liegen in `libraries-suche-repo.ts`.
 *
 * Bis zur Naht (Stufe 3) lagen diese Abfragen in `LibraryService`,
 * `chat/loader.ts`; das Verhalten ist unverändert übernommen.
 */

import type { Collection } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'
import type { FavoriteEntry, Library } from '@/types/library'
import { buildCaseInsensitiveEmailRegex } from '@/lib/auth/user-email'

export interface UserLibraries {
  email: string // Statt userId eine E-Mail-Adresse verwenden
  name: string
  libraries: Library[]
  lastUpdated: Date
}

/** Name der Sammlung; `MONGODB_COLLECTION_NAME` wie bisher in `LibraryService`. */
export function getLibrariesCollectionName(): string {
  return process.env.MONGODB_COLLECTION_NAME || 'libraries'
}

export async function getLibrariesCollection(): Promise<Collection<UserLibraries>> {
  return getCollection<UserLibraries>(getLibrariesCollectionName())
}

/**
 * Alle Konto-Einträge einer E-Mail. Zuerst exakt, dann für alte Datensätze
 * mit abweichender Groß-/Kleinschreibung über einen Regex.
 */
export async function findUserEntriesByEmail(normalizedEmail: string): Promise<UserLibraries[]> {
  const collection = await getLibrariesCollection()
  const exakt = await collection.find({ email: normalizedEmail }).toArray()
  if (exakt && exakt.length > 0) return exakt
  return collection.find({ email: { $regex: buildCaseInsensitiveEmailRegex(normalizedEmail) } }).toArray()
}

/** Ein Konto-Eintrag, exakt oder case-insensitiv gefunden; null, wenn keiner existiert. */
export async function findUserEntryByEmail(normalizedEmail: string): Promise<UserLibraries | null> {
  const collection = await getLibrariesCollection()
  return (
    (await collection.findOne({ email: normalizedEmail })) ||
    (await collection.findOne({ email: { $regex: buildCaseInsensitiveEmailRegex(normalizedEmail) } }))
  )
}

/** Setzt Libraries und Namen eines bestehenden Eintrags (Schlüssel: die gespeicherte E-Mail). */
export async function updateUserEntry(
  storedEmail: string,
  set: { libraries: Library[]; name: string; lastUpdated: Date },
): Promise<boolean> {
  const collection = await getLibrariesCollection()
  const result = await collection.updateOne({ email: storedEmail }, { $set: set })
  return result.acknowledged
}

export async function insertUserEntry(entry: UserLibraries): Promise<boolean> {
  const collection = await getLibrariesCollection()
  const result = await collection.insertOne(entry)
  return result.acknowledged
}

/** Favoriten einer Library des Kontos (positional `$`); true, wenn etwas geändert wurde. */
export async function setLibraryFavorites(
  normalizedEmail: string,
  libraryId: string,
  favorites: FavoriteEntry[],
): Promise<boolean> {
  const collection = await getLibrariesCollection()
  const result = await collection.updateOne(
    { email: normalizedEmail, 'libraries.id': libraryId },
    { $set: { 'libraries.$.favorites': favorites, lastUpdated: new Date() } },
  )
  return result.modifiedCount > 0
}

/** E-Mail des Kontos, in dessen Dokument die Library-ID vorkommt (Owner); null, wenn keins. */
export async function findOwnerEmailByLibraryId(libraryId: string): Promise<string | null> {
  const collection = await getLibrariesCollection()
  const row = await collection.findOne({ 'libraries.id': libraryId }, { projection: { email: 1 } })
  const email = typeof row?.email === 'string' ? row.email.trim() : ''
  return email || null
}

/**
 * Owner-E-Mail über einen Durchlauf aller Konten (erstes Konto in natürlicher
 * Reihenfolge, das die Library trägt). Bewusst wie bisher in `chat/loader.ts`
 * (Migrationspfad, liest fest `libraries`) und in der Zugriffsanfrage (liest
 * `getLibrariesCollectionName()`); `findOwnerEmailByLibraryId` nutzt den Index.
 */
export async function scanOwnerEmailByLibraryId(libraryId: string, collectionName: string): Promise<string | null> {
  const collection = await getCollection<UserLibraries>(collectionName)
  const allEntries = await collection.find({}).toArray()
  for (const entry of allEntries) {
    if (entry.libraries && Array.isArray(entry.libraries)) {
      if (entry.libraries.find((lib: Library) => lib.id === libraryId)) return entry.email
    }
  }
  return null
}
