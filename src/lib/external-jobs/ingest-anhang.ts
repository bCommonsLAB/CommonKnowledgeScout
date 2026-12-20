/**
 * @fileoverview Ein Weg zum Such-Anhang: Entscheidung (P6) plus Aufbau.
 *
 * @description
 * Befund B2 (20.12.2026): `dokument_publizieren` rief den Ingest ohne Anhang
 * auf, nur die Pipeline (`phase-ingest`) baute ihn. Eine Katalogseite mit
 * `original_url` kam nach dem Publizieren mit 3 Chunks in den Index, der
 * Volltext erst nach `index_aktualisieren`. Beide Aufrufer gehen jetzt ueber
 * diese Funktion: dieselbe Entscheidung (Lauf vor Library vor Standard), derselbe
 * Aufbau, dieselbe Regel fuer `ingestedIsTransformation`.
 *
 * @module external-jobs
 */

import type { StorageProvider } from '@/lib/storage/types'
import type { SourceAppendix } from '@/types/external-jobs'
import type { Library } from '@/types/library'
import { buildSourceAppendix } from '@/lib/external-jobs/ingest-source-appendix'
import { resolveAppendixDecision, type AppendixDecision } from '@/lib/external-jobs/ingest-appendix-decision'

export interface IngestAnhang {
  entscheidung: AppendixDecision
  /** null: abgeschaltet oder nichts anzuhaengen (siehe `buildSourceAppendix`). */
  anhang: SourceAppendix | null
}

/** Ist der ingestierte Text eine Transformation (nicht das Transkript selbst)? */
export function istTransformationText(meta: Record<string, unknown>): boolean {
  return typeof meta.template === 'string' && meta.template.trim().length > 0
}

export async function baueIngestAnhang(args: {
  /** Parameter des Laufs (Pipeline); ohne Lauf (Bruecke) `undefined`. */
  parameters: Record<string, unknown> | undefined
  /** Library fuer die Voreinstellung; `undefined` nur, wenn der Lauf selbst entscheidet. */
  library: Pick<Library, 'config'> | undefined
  libraryId: string
  sourceId: string
  sourceName: string
  parentId?: string
  targetLanguage: string
  provider: StorageProvider
  /** Frontmatter des ingestierten Markdowns. */
  meta: Record<string, unknown>
}): Promise<IngestAnhang> {
  const entscheidung = resolveAppendixDecision({ parameters: args.parameters, library: args.library })
  if (!entscheidung.anhang) return { entscheidung, anhang: null }
  const anhang = await buildSourceAppendix({
    libraryId: args.libraryId,
    sourceId: args.sourceId,
    sourceName: args.sourceName,
    parentId: args.parentId,
    targetLanguage: args.targetLanguage,
    provider: args.provider,
    meta: args.meta,
    ingestedIsTransformation: istTransformationText(args.meta),
  })
  return { entscheidung, anhang }
}
