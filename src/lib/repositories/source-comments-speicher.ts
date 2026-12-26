/**
 * @fileoverview Schnittstelle der Domaene `source_comments` (Notizen an Quellen, Welle P3).
 *
 * Zwei Umsetzungen: MongoDB (`source-comments-mongo.ts`, Server) und SQL
 * (`source-comments-sql.ts`, PostgreSQL/PGlite). Fassade ist
 * `source-comments-repo.ts` (Pruefungen, Rechte des Autors, Revisionen); die
 * Wahl trifft `src/lib/db/umsetzung.ts`.
 *
 * Ein- und Ausgaben sind einfache Daten (Zielbild Betriebsarten §11,
 * Leitplanke 1); die Kennung ist Text mit 24 Hex-Zeichen. Fuer die
 * Galerie-Abfrage (P6) ist `zahlen` der Baustein fuer `commentCount`.
 */

import 'server-only'
import type { SourceComment, SourceCommentRevision } from '@/types/source-comment'

export interface NeuerKommentar {
  libraryId: string
  fileId: string
  authorEmail: string
  body: string
  createdAt: Date
}

export interface KommentareSpeicher {
  /** Ist das eine Kennung, die diese Umsetzung vergibt? Sonst gibt es den Kommentar nicht. */
  gueltigeKennung(commentId: string): boolean
  /** Alle Kommentare einer Quelle (auch geloeschte), aelteste zuerst. */
  liste(libraryId: string, fileId: string, authorEmail?: string): Promise<SourceComment[]>
  /** Anzahl nicht geloeschter Kommentare je Quelle; Quellen ohne Kommentar fehlen. */
  zahlen(libraryId: string, fileIds: string[], authorEmail?: string): Promise<Record<string, number>>
  lesen(commentId: string): Promise<SourceComment | null>
  anlegen(kommentar: NeuerKommentar): Promise<SourceComment>
  /** Neuer Text; die alte Fassung kommt vorne in `revisions`. null, wenn es den Kommentar nicht mehr gibt. */
  aendern(commentId: string, body: string, editedAt: Date, revision: SourceCommentRevision): Promise<SourceComment | null>
  /** Markiert als geloescht. null, wenn es den Kommentar nicht mehr gibt. */
  alsGeloeschtMarkieren(commentId: string, deletedAt: Date, deletedBy: string): Promise<SourceComment | null>
  /** Alle Kommentare zu den Quellen, auch als geloescht markierte (sie tragen ihren Text weiter). */
  anzahlZuQuellen(libraryId: string, fileIds: string[]): Promise<number>
  /** Entfernt sie samt frueheren Fassungen; nur mit der Quelle (shadow-twin-contracts §10). */
  loescheZuQuellen(libraryId: string, fileIds: string[]): Promise<number>
}
