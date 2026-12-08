/**
 * @fileoverview Schnittstelle der Domaene `libraries` (Welle P2).
 *
 * Zwei Umsetzungen: MongoDB (`libraries-mongo.ts`, `libraries-suche-mongo.ts`;
 * Server) und SQL (`libraries-sql.ts`, `libraries-suche-sql.ts`;
 * PostgreSQL/PGlite). Fassaden sind `libraries-repo.ts` (Konten) und
 * `libraries-suche-repo.ts` (ueber alle Konten); die Wahl trifft
 * `src/lib/db/umsetzung.ts`.
 *
 * Ein- und Ausgaben sind einfache Daten, ohne MongoDB- oder Drizzle-Typen
 * (Zielbild Betriebsarten §11, Leitplanke 1): Die Schnittstelle soll sich
 * spaeter auch ueber eine Verbindung zu einer Web-Instanz bedienen lassen.
 *
 * Wo die Reihenfolge mehrerer Treffer nicht festgelegt ist (mehrere Konten mit
 * derselben Library), nimmt MongoDB die natuerliche Reihenfolge, SQL die nach
 * Besitzer und Stelle. Bei eindeutigen Daten ist das Ergebnis gleich.
 */

import 'server-only'
import type { FavoriteEntry, Library } from '@/types/library'

/** Ein Konto mit seinen Libraries (in MongoDB ein Dokument der Sammlung). */
export interface UserLibraries {
  email: string // Statt userId eine E-Mail-Adresse verwenden
  name: string
  libraries: Library[]
  lastUpdated: Date
}

export interface KontoAenderung {
  libraries: Library[]
  name: string
  lastUpdated: Date
}

/** Konto-bezogene Zugriffe (`libraries-repo.ts`). */
export interface LibraryKontenSpeicher {
  /** Alle Konten einer E-Mail: exakt, sonst ohne Ruecksicht auf Gross-/Kleinschreibung. */
  kontenZurEmail(normalizedEmail: string): Promise<UserLibraries[]>
  /** Ein Konto, exakt oder ohne Ruecksicht auf Gross-/Kleinschreibung; null, wenn keins. */
  kontoZurEmail(normalizedEmail: string): Promise<UserLibraries | null>
  /**
   * Ersetzt Libraries, Namen und Zeitstempel des Kontos mit genau dieser
   * E-Mail. true, wenn die Schreibung angenommen wurde — wie `acknowledged` in
   * MongoDB auch dann, wenn kein Konto passt (dann aendert sich nichts).
   */
  kontoAendern(storedEmail: string, aenderung: KontoAenderung): Promise<boolean>
  /** Legt ein Konto an; SQL wirft, wenn die E-Mail schon ein Konto hat. */
  kontoAnlegen(konto: UserLibraries): Promise<boolean>
  /** Favoriten der ersten Library mit dieser ID im Konto (E-Mail exakt); true, wenn gefunden. */
  favoritenSetzen(normalizedEmail: string, libraryId: string, favorites: FavoriteEntry[]): Promise<boolean>
  /** E-Mail des Kontos, das die Library traegt (Besitzer), getrimmt; null, wenn keins. */
  besitzerZurLibrary(libraryId: string): Promise<string | null>
}

/** Woran eine einzelne Library ueber alle Konten gesucht wird. */
export type LibrarySuche =
  | { nach: 'id'; libraryId: string }
  | { nach: 'oeffentlich-id'; libraryId: string }
  | { nach: 'oeffentlich-slug'; slugName: string }
  | { nach: 'veroeffentlichungs-slug'; slugName: string }

/** Abfragen ueber alle Konten (`libraries-suche-repo.ts`). */
export interface LibrarySucheSpeicher {
  /** Oeffentliche Libraries mit Slug fuer die Startseite (`showOnHomepage` fehlend = ja), je ID einmal. */
  oeffentlicheLibraries(): Promise<Library[]>
  /** Erste Library, auf die die Suche passt, oder null. */
  ersteLibrary(suche: LibrarySuche): Promise<Library | null>
  /** Libraries, die den Slug als Adress-, frueheren Adress- oder Veroeffentlichungs-Slug tragen. */
  slugBelegung(slug: string): Promise<Array<{ id: string; label: string }>>
  /** Traegt eine oeffentliche Library (ausser `ohneLibraryId`) diesen Veroeffentlichungs-Slug? */
  oeffentlicherSlugVergeben(slugName: string, ohneLibraryId?: string): Promise<boolean>
}
