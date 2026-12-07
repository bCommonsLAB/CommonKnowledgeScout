/**
 * @fileoverview Abfragen ueber alle Konten der Library-Konfiguration.
 *
 * @description
 * Fassade der Domaene `libraries` (P2, `library-lebenszyklus.plan.md` §11):
 * oeffentliche Libraries, Slug-Belegung und Library nach ID. Die Daten liegen
 * je nach `KS_DB_MODE` in MongoDB oder PostgreSQL/PGlite; Schnittstelle in
 * `libraries-speicher.ts`. Konto-bezogene Zugriffe: `libraries-repo.ts`.
 */

import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import type { Library } from '@/types/library'
import type { LibrarySucheSpeicher } from './libraries-speicher'
import { mongoLibrarySuche } from './libraries-suche-mongo'
import { sqlLibrarySuche } from './libraries-suche-sql'
import { webLibrarySuche } from './libraries-suche-web'

/**
 * Umsetzung nach `KS_DB_MODE` (MongoDB oder SQL); fuer eine bestimmte Library
 * auch ueber ihre Web-Instanz (Welle H2), nur bei der Suche nach Kennung.
 */
function suche(fuer?: { libraryId: string }): Promise<LibrarySucheSpeicher> {
  return waehleUmsetzung({ mongodb: mongoLibrarySuche, postgres: sqlLibrarySuche, webInstanz: webLibrarySuche }, fuer)
}

/** Oeffentliche Libraries mit Slug fuer die Startseite, je ID einmal. */
export async function findAllPublicLibraries(): Promise<Library[]> {
  return (await suche()).oeffentlicheLibraries()
}

export async function findPublicLibraryById(libraryId: string): Promise<Library | null> {
  return (await suche()).ersteLibrary({ nach: 'oeffentlich-id', libraryId })
}

export async function findPublicLibraryBySlug(slugName: string): Promise<Library | null> {
  return (await suche()).ersteLibrary({ nach: 'oeffentlich-slug', slugName })
}

/** Library nach Veroeffentlichungs-Slug, ohne isPublic-Filter. */
export async function findLibraryByPublishingSlug(slugName: string): Promise<Library | null> {
  return (await suche()).ersteLibrary({ nach: 'veroeffentlichungs-slug', slugName })
}

/** Library nach ID ueber alle Konten (owner-unabhaengig). */
export async function findLibraryById(libraryId: string): Promise<Library | null> {
  return (await suche({ libraryId })).ersteLibrary({ nach: 'id', libraryId })
}

/** Wer traegt diesen Slug als Adress-, frueheren Adress- oder Veroeffentlichungs-Slug? */
export async function findSlugOccupancy(slug: string): Promise<Array<{ id: string; label: string }>> {
  return (await suche()).slugBelegung(slug)
}

/** Ist der Slug von einer oeffentlichen Library belegt (optional ohne die genannte)? */
export async function isPublicSlugTaken(slugName: string, excludeLibraryId?: string): Promise<boolean> {
  return (await suche()).oeffentlicherSlugVergeben(slugName, excludeLibraryId)
}
