/**
 * @fileoverview Schnittstelle der Domaene `transcript_segments` (Welle P5).
 *
 * Zwei Umsetzungen: MongoDB (`transcript-segments-mongo.ts`, eine Sammlung je
 * Library) und SQL (`transcript-segments-sql.ts`, Tabelle `transcript_segments`
 * mit Spalte `library_id`). Fassade ist `transcript-segments-repo.ts`; sie
 * prueft Eingaben, die Umsetzungen speichern nur. Ein Eintrag je Quelle.
 */

import 'server-only'
import type { TranscriptSegment } from '@/lib/transkript-verlaesslichkeit/segmente'
import type { SaveTranscriptSegmentsArgs, TranscriptSegmentsDocument } from './transcript-segments-repo'

export interface TranscriptSegmentsSpeicher {
  /** Anlegen oder ersetzen: alle Lauf-Angaben und `updatedAt`; `createdAt` nur beim Anlegen. */
  speichere(args: SaveTranscriptSegmentsArgs, jetzt: string): Promise<void>
  /** Eintrag ohne `_id`; null, wenn es keinen gibt. */
  lies(libraryId: string, sourceId: string): Promise<TranscriptSegmentsDocument | null>
  /** Nur die Segmente und `updatedAt`; false, wenn es keinen Eintrag gibt. */
  ersetzeSegmente(libraryId: string, sourceId: string, segments: TranscriptSegment[], jetzt: string): Promise<boolean>
  /** Neue Quell-Kennung; Anzahl geaenderter Eintraege. Wirft, wenn die neue schon belegt ist. */
  schluesselNeu(libraryId: string, alteSourceId: string, neueSourceId: string, jetzt: string): Promise<number>
  /** Entfernt den Eintrag der Quelle; ohne Eintrag nichts. */
  loesche(libraryId: string, sourceId: string): Promise<void>
}
