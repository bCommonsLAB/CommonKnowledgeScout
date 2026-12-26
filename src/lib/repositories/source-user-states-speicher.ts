/**
 * @fileoverview Schnittstelle der Domaene `source_user_states` (Sterne, Welle P3).
 *
 * Zwei Umsetzungen: MongoDB (`source-user-states-mongo.ts`, Server) und SQL
 * (`source-user-states-sql.ts`, PostgreSQL/PGlite). Fassade ist
 * `source-user-states-repo.ts`; die Wahl trifft `src/lib/db/umsetzung.ts`.
 *
 * Ein- und Ausgaben sind einfache Daten (Zielbild Betriebsarten §11,
 * Leitplanke 1). E-Mails kommen bereits normalisiert an; Pruefung und
 * Normalisierung macht die Fassade.
 *
 * Fuer die Galerie-Abfrage (P6): `sterneJeQuelle` und
 * `quellenMitMindestSternen` sind die Bausteine, die eine SQL-Galerie ohne
 * `$lookup` braucht (Zahl, Namen, eigener Stern; Filter `starred=<k>`).
 */

import 'server-only'
import type { SourceUserStateValue } from '@/types/source-user-state'

/** Ein Stern einer Person an einer Quelle. */
export interface SternZeile {
  fileId: string
  userEmail: string
  /** Anzeigename zur Schreibzeit; fehlt bei alten Eintraegen. */
  userDisplayName?: string
}

export interface SterneSpeicher {
  /** Eigene Zustaende einer Person in einer Library. */
  eigeneZustaende(libraryId: string, userEmail: string): Promise<Array<{ fileId: string; state: SourceUserStateValue }>>
  /** Setzt den Zustand (anlegen oder aendern); `createdAt` bleibt beim Aendern. */
  zustandSetzen(libraryId: string, fileId: string, userEmail: string, state: SourceUserStateValue, jetzt: Date, userDisplayName?: string): Promise<void>
  /** Loescht den Zustand, falls vorhanden. */
  zustandLoeschen(libraryId: string, fileId: string, userEmail: string): Promise<void>
  /** Setzt den Anzeigenamen an allen Eintraegen der Person in der Library (Lazy-Backfill). */
  anzeigenameNachziehen(libraryId: string, userEmail: string, userDisplayName: string): Promise<void>
  /** Alle Sterne (`favorite`) an den genannten Quellen. */
  sterneJeQuelle(libraryId: string, fileIds: string[]): Promise<SternZeile[]>
  /** Quellen mit mindestens `k` Sternen (Reihenfolge nicht festgelegt). */
  quellenMitMindestSternen(libraryId: string, k: number): Promise<string[]>
  /** Alle Zustaende (Sterne und „nicht wichtig“) an den Quellen. */
  anzahlZuQuellen(libraryId: string, fileIds: string[]): Promise<number>
  /** Entfernt sie; nur mit der Quelle (shadow-twin-contracts §10). */
  loescheZuQuellen(libraryId: string, fileIds: string[]): Promise<number>
}
