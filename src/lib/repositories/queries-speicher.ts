/**
 * @fileoverview Schnittstelle der Domaene `queries` (Fragen-Log und Antwort-Cache, Welle P3).
 *
 * Zwei Umsetzungen: MongoDB (`queries-mongo.ts` + `queries-verwaltung-mongo.ts`,
 * Server) und SQL (`queries-sql.ts` + `queries-verwaltung-sql.ts`,
 * PostgreSQL/PGlite). Fassaden bleiben unter `src/lib/db/`: `queries-repo`,
 * `queries-popular`, `queries-verbrauch`, `queries-verwaltung`; die Wahl trifft
 * `src/lib/db/umsetzung.ts`.
 *
 * Ein- und Ausgaben sind einfache Daten ohne MongoDB-`_id` (Zielbild
 * Betriebsarten §11, Leitplanke 1). Die Cache-Regel (Contract chat-contracts §5):
 * Treffer = gleicher Hash und gleiche Library, Antwort oder Themenuebersicht
 * vorhanden, nicht verworfen (`cacheInvalidatedAt` leer).
 */

import 'server-only'
import type { QueryLog, QueryRetrievalStep } from '@/types/query-log'
import type { VerbrauchZeile } from '@/lib/verbrauch/rechnen'
import type { FrageZeile } from '@/lib/db/queries-popular'
import type { FragenBezug } from './queries-quellen'
import type { FragenLogFilter, FragenLogGruppe } from '@/lib/db/queries-verwaltung'

/** Wer ein Log angelegt hat: angemeldete Person oder anonyme Sitzung. */
export type FragenBesitz = { userEmail: string } | { sessionId: string }

/** Ein Log ohne Erstellerdaten (Verwaltungssicht). */
export type LogOhneErsteller = Omit<QueryLog, 'userEmail' | 'sessionId'>

export interface FragenSpeicher {
  anlegen(log: QueryLog): Promise<void>
  schrittAnhaengen(queryId: string, schritt: QueryRetrievalStep): Promise<void>
  /** Setzt die genannten Felder (ohne `queryId` und `createdAt`). */
  teilweiseAendern(queryId: string, felder: Partial<QueryLog>): Promise<void>
  lesen(libraryId: string, queryId: string): Promise<QueryLog | null>
  /** Juengste Logs der Person, im Chat (`chatId`) oder sonst in der Library. */
  juengste(besitz: FragenBesitz, ort: { chatId: string } | { libraryId: string }, limit: number): Promise<QueryLog[]>
  /** Loescht ein Log der Person oder (Owner) eines in der Library; true, wenn geloescht. */
  loeschen(queryId: string, bedingung: FragenBesitz | { libraryId: string }): Promise<boolean>
  /** Juengster Cache-Treffer zu Hash und Library, oder null. */
  cacheTreffer(cacheHash: string, libraryId: string): Promise<QueryLog | null>
  /** Fragen seit `seit`, juengste zuerst, hoechstens `max` (populaere Fragen). */
  fragenSeit(libraryId: string, seit: Date, max: number): Promise<FrageZeile[]>
  /** Beantwortete Eintraege (`status: ok`) im Zeitraum, nur Verbrauchsfelder, juengste zuerst. */
  verbrauchZeilen(libraryId: string, von: Date, bis: Date, max: number): Promise<VerbrauchZeile[]>
  /** Juengster Eintrag je Cache-Hash (ohne Hash: je queryId), juengste zuerst. */
  gruppen(filter: FragenLogFilter, max: number): Promise<FragenLogGruppe[]>
  /** Anzahl Hash-Gruppen, die noch als Treffer gelten. */
  gueltigeAntworten(libraryId: string): Promise<number>
  /** Setzt `cacheInvalidatedAt` auf alle gueltigen Eintraege bzw. auf alle mit dem Hash der genannten. */
  verwerfen(libraryId: string, ziel: { alle: true } | { queryIds: string[] }, zeitpunkt: Date): Promise<{ verworfen: number; gefunden?: number }>
  eintragOhneErsteller(libraryId: string, queryId: string): Promise<LogOhneErsteller | null>
  /** Worauf die Eintraege der Library zeigen (ohne Texte); Grundlage fuer `fragenMitQuellen`. */
  bezuege(libraryId: string): Promise<FragenBezug[]>
  /**
   * Entfernt die Eintraege samt Frage, Antwort und Quellen. Von beantworteten
   * bleiben die Verbrauchszahlen (`verbrauchsRest`). Liefert, wie viele es waren.
   */
  entfernenBisAufVerbrauch(libraryId: string, queryIds: string[]): Promise<number>
}
