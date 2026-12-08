/**
 * @fileoverview Repository der Library-Konfiguration: Konten mit ihren Libraries.
 *
 * @description
 * Fassade der Domaene `libraries` (P2, `library-lebenszyklus.plan.md` §11).
 * Einzige Stelle, an der die Library-Konfigurationen eines Kontos gelesen und
 * geschrieben werden. Die Daten liegen je nach `KS_DB_MODE` in MongoDB (ein
 * Dokument je Konto) oder PostgreSQL/PGlite (eine Zeile je Library mit
 * Besitzer); Schnittstelle in `libraries-speicher.ts`. Abfragen ueber alle
 * Konten (oeffentliche Libraries, Slugs, Library nach ID) liegen in
 * `libraries-suche-repo.ts`.
 */

import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import type { FavoriteEntry, Library } from '@/types/library'
import { mongoLibraryKonten } from './libraries-mongo'
import type { LibraryKontenSpeicher, UserLibraries } from './libraries-speicher'
import { sqlLibraryKonten } from './libraries-sql'

export type { UserLibraries } from './libraries-speicher'

/** Umsetzung nach `KS_DB_MODE` (MongoDB oder SQL). */
function konten(): Promise<LibraryKontenSpeicher> {
  return waehleUmsetzung({ mongodb: mongoLibraryKonten, postgres: sqlLibraryKonten })
}

/**
 * Alle Konto-Eintraege einer E-Mail. Zuerst exakt, dann fuer alte Datensaetze
 * mit abweichender Gross-/Kleinschreibung.
 */
export async function findUserEntriesByEmail(normalizedEmail: string): Promise<UserLibraries[]> {
  return (await konten()).kontenZurEmail(normalizedEmail)
}

/** Ein Konto-Eintrag, exakt oder case-insensitiv gefunden; null, wenn keiner existiert. */
export async function findUserEntryByEmail(normalizedEmail: string): Promise<UserLibraries | null> {
  return (await konten()).kontoZurEmail(normalizedEmail)
}

/** Setzt Libraries und Namen eines bestehenden Eintrags (Schluessel: die gespeicherte E-Mail). */
export async function updateUserEntry(
  storedEmail: string,
  set: { libraries: Library[]; name: string; lastUpdated: Date },
): Promise<boolean> {
  return (await konten()).kontoAendern(storedEmail, set)
}

export async function insertUserEntry(entry: UserLibraries): Promise<boolean> {
  return (await konten()).kontoAnlegen(entry)
}

/** Favoriten einer Library des Kontos; true, wenn etwas geaendert wurde. */
export async function setLibraryFavorites(
  normalizedEmail: string,
  libraryId: string,
  favorites: FavoriteEntry[],
): Promise<boolean> {
  return (await konten()).favoritenSetzen(normalizedEmail, libraryId, favorites)
}

/** E-Mail des Kontos, in dem die Library-ID vorkommt (Owner); null, wenn keins. */
export async function findOwnerEmailByLibraryId(libraryId: string): Promise<string | null> {
  return (await konten()).besitzerZurLibrary(libraryId)
}
