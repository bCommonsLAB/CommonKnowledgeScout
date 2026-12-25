/**
 * @fileoverview Satz-Segmente eines Audio-Transkripts, Fassade der Domaene.
 *
 * @description
 * Ein Dokument je Quelle — wie der Transkript-Datensatz im Shadow-Twin
 * (`artifacts.transcript`, ein Record ohne Sprach-Schluessel): die Segmente des letzten
 * Transkriptions-Laufs mit Zeitmarken und Verlaesslichkeitswerten. Bewusst NICHT
 * im Shadow-Twin-Dokument — bei 50 Minuten Audio sind das ~300–600 Eintraege,
 * die jede Twin-Abfrage mitschleppen wuerde. Jeder neue Lauf ersetzt das
 * Dokument (auch mit leerer Liste), damit nie Werte eines alten Laufs neben
 * einem neuen Transkript stehen.
 *
 * Key ist die `sourceId`. Auf pfadbasierten Providern aendert ein Umzug sie;
 * `rekeyTranscriptSegments` zieht nach (Aufruf in `move-family.ts`).
 *
 * Die Daten liegen je nach `KS_DB_MODE` in MongoDB (Sammlung
 * `transcript_segments__<libraryId>`) oder PostgreSQL/PGlite (Tabelle
 * `transcript_segments`, Welle P5; Schnittstelle `transcript-segments-speicher.ts`).
 *
 * @module repositories
 */

import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import type { TranscriptSegment, TranslatedChunk } from '@/lib/transkript-verlaesslichkeit/segmente'
import { mongoTranscriptSegments } from './transcript-segments-mongo'
import { sqlTranscriptSegments } from './transcript-segments-sql'
import type { TranscriptSegmentsSpeicher } from './transcript-segments-speicher'

export { getTranscriptSegmentsCollectionName } from './transcript-segments-mongo'

export interface TranscriptSegmentsDocument {
  _id?: string
  libraryId: string
  sourceId: string
  /** Zielsprache des Laufs (nur Information; der Schluessel ist die Quelle). */
  targetLanguage: string
  jobId: string
  llmModel: string | null
  dataLanguage: string | null
  segments: TranscriptSegment[]
  /** Uebersetzte Stuecke des Gesamttexts; null = Secretary meldet es nicht (unbekannt). */
  translatedChunks?: TranslatedChunk[] | null
  createdAt: string
  updatedAt: string
}

/** Umsetzung nach `KS_DB_MODE` (MongoDB oder SQL). */
function speicher(): Promise<TranscriptSegmentsSpeicher> {
  return waehleUmsetzung({ mongodb: mongoTranscriptSegments, postgres: sqlTranscriptSegments })
}

export interface SaveTranscriptSegmentsArgs {
  libraryId: string
  sourceId: string
  targetLanguage: string
  jobId: string
  llmModel: string | null
  dataLanguage: string | null
  segments: TranscriptSegment[]
  translatedChunks: TranslatedChunk[] | null
}

/** Ersetzt die Segmente der Quelle (Upsert) — auch mit leerer Liste. */
export async function saveTranscriptSegments(args: SaveTranscriptSegmentsArgs): Promise<void> {
  if (!args.libraryId || !args.sourceId) throw new Error('saveTranscriptSegments: libraryId und sourceId erforderlich')
  await (await speicher()).speichere(args, new Date().toISOString())
}

export async function getTranscriptSegments(args: {
  libraryId: string
  sourceId: string
}): Promise<TranscriptSegmentsDocument | null> {
  return (await speicher()).lies(args.libraryId, args.sourceId)
}

/** Nur die Segmente ersetzen (z. B. nach einer Korrektur) — Lauf-Angaben bleiben. */
export async function updateTranscriptSegmentTexts(args: { libraryId: string; sourceId: string; segments: TranscriptSegment[] }): Promise<void> {
  const getroffen = await (await speicher()).ersetzeSegmente(args.libraryId, args.sourceId, args.segments, new Date().toISOString())
  if (!getroffen) throw new Error(`Keine Segmente fuer ${args.sourceId} — nichts nachzuziehen`)
}

/** Nach einem Umzug mit Id-Wechsel: Segmente der Quelle auf die neue Id. */
export async function rekeyTranscriptSegments(libraryId: string, alteSourceId: string, neueSourceId: string): Promise<number> {
  if (alteSourceId === neueSourceId) return 0
  return (await speicher()).schluesselNeu(libraryId, alteSourceId, neueSourceId, new Date().toISOString())
}

/** Nur beim bewussten Loeschen der Quelle (`src/lib/quelle-loeschen/`). */
export async function deleteTranscriptSegments(libraryId: string, sourceId: string): Promise<void> {
  if (!libraryId || !sourceId) throw new Error('deleteTranscriptSegments: libraryId und sourceId erforderlich')
  await (await speicher()).loesche(libraryId, sourceId)
}
