/**
 * @fileoverview Kapitel-Vektoren aus einer Embedding-Datei in den Index (ADR 0015, Stufe 2).
 *
 * @description
 * Der heutige Ingest bettet keine Kapitel ein; Kapitel-Vektoren
 * (`kind: 'chapterSummary'`) im Bestand stammen aus der Route `upsert-file`.
 * Beim Aufbau aus dem Ordner stehen sie in der Embedding-Datei
 * (`docs/contracts/embedding-datei-format.md` §5) und werden hier in dieselbe
 * Form gebracht, die `upsert-file` schrieb: `_id` = `<fileId>-chap-<chapterId>`,
 * die Kapitel-Angaben auf oberster Ebene. Den Veroeffentlichungs-Status
 * spiegelt der Ingest danach wie an den Chunks (`setChunkPublicationStatus`).
 *
 * @module ingestion
 */

import type { VectorDocument } from '@/lib/repositories/vector-repo'
import type { VorberechnetesKapitel } from './vorberechnete-einbettung'

export function baueKapitelVektoren(args: {
  kapitel: VorberechnetesKapitel[]
  fileId: string
  fileName: string
  libraryId: string
  userEmail: string
  jetzt?: Date
}): VectorDocument[] {
  const upsertedAt = (args.jetzt ?? new Date()).toISOString()
  return args.kapitel.map((k) => ({
    ...k.felder,
    _id: `${args.fileId}-chap-${k.chapterId}`,
    kind: 'chapterSummary' as const,
    libraryId: args.libraryId,
    user: args.userEmail,
    fileId: args.fileId,
    fileName: args.fileName,
    chapterId: k.chapterId,
    text: k.text,
    embedding: k.embedding,
    upsertedAt,
  }))
}
