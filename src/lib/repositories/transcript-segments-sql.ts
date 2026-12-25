/**
 * @fileoverview Domaene `transcript_segments` in PostgreSQL/PGlite (Welle P5).
 * Schnittstelle in `transcript-segments-speicher.ts`, Tabelle in
 * `src/lib/db/schema/shadow-twins.ts` (eine fuer alle Libraries, Schluessel
 * `library_id` + `source_id` wie der eindeutige Index in MongoDB).
 */

import 'server-only'
import { and, eq } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { transcriptSegments as t } from '@/lib/db/schema'
import type { TranscriptSegment, TranslatedChunk } from '@/lib/transkript-verlaesslichkeit/segmente'
import { wieBson } from './shadow-twin-sql-hilfen'
import type { TranscriptSegmentsDocument } from './transcript-segments-repo'
import type { TranscriptSegmentsSpeicher } from './transcript-segments-speicher'

type Zeile = typeof t.$inferSelect

/** Zeile → Dokument wie aus MongoDB (ohne `_id`). */
function alsDokument(z: Zeile): TranscriptSegmentsDocument {
  return {
    libraryId: z.libraryId, sourceId: z.sourceId, targetLanguage: z.targetLanguage, jobId: z.jobId,
    llmModel: z.llmModel, dataLanguage: z.dataLanguage, segments: z.segments as TranscriptSegment[],
    translatedChunks: z.translatedChunks as TranslatedChunk[] | null, createdAt: z.createdAt, updatedAt: z.updatedAt,
  }
}

export function sqlTranscriptSegments(db: Datenbank): TranscriptSegmentsSpeicher {
  const eintrag = (libraryId: string, sourceId: string) => and(eq(t.libraryId, libraryId), eq(t.sourceId, sourceId))

  return {
    async speichere(args, jetzt) {
      const lauf = {
        targetLanguage: args.targetLanguage, jobId: args.jobId, llmModel: args.llmModel, dataLanguage: args.dataLanguage,
        segments: wieBson(args.segments), translatedChunks: args.translatedChunks === null ? null : wieBson(args.translatedChunks),
        updatedAt: jetzt,
      }
      await db.insert(t).values({ libraryId: args.libraryId, sourceId: args.sourceId, ...lauf, createdAt: jetzt })
        .onConflictDoUpdate({ target: [t.libraryId, t.sourceId], set: lauf })
    },
    async lies(libraryId, sourceId) {
      const [z] = await db.select().from(t).where(eintrag(libraryId, sourceId))
      return z ? alsDokument(z) : null
    },
    async ersetzeSegmente(libraryId, sourceId, segments, jetzt) {
      const zeilen = await db.update(t).set({ segments: wieBson(segments), updatedAt: jetzt })
        .where(eintrag(libraryId, sourceId)).returning({ sourceId: t.sourceId })
      return zeilen.length > 0
    },
    async schluesselNeu(libraryId, alteSourceId, neueSourceId, jetzt) {
      const zeilen = await db.update(t).set({ sourceId: neueSourceId, updatedAt: jetzt })
        .where(eintrag(libraryId, alteSourceId)).returning({ sourceId: t.sourceId })
      return zeilen.length
    },
    async loesche(libraryId, sourceId) {
      await db.delete(t).where(eintrag(libraryId, sourceId))
    },
  }
}
