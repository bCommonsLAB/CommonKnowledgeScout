/**
 * @fileoverview Volltext-Job einreihen: eine Markdown-Datei mit `original_url`
 * bekommt das Transkript ihres Originals (Welle Q1, Konzept v6 §15).
 *
 * @description
 * Dieselbe Job-Form wie `enqueueSourceDocumentJob` fuer PDF (Mistral OCR,
 * Callback), mit vier Unterschieden:
 * - `correlation.source` ist die Markdown-Datei (Traeger); `originalUrl`
 *   sagt der Start-Route, dass das Original ueber die Adresse in den
 *   Arbeitsspeicher geladen wird statt aus dem Speicher (`original-fuer-job.ts`).
 * - Nur Transkript: keine Vorlage, kein Ingest (Extract-Only). Der Volltext
 *   kommt danach ueber eine Neu-Ingestion in die Suche.
 * - Keine Bilder: weder Seitenbilder noch OCR-Bilder — es entsteht nichts im
 *   Ordner und nichts im Web-Speicher (`phases.images: false`).
 * - Der Schluessel des Transkripts ist der bestehende
 *   `(sourceId der Datei, 'transcript', Sprache)` — Datei `_<Datei>.md/<Datei>.md`.
 *
 * @module volltext
 */

import crypto from 'crypto'
import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import type { ExternalJob } from '@/types/external-job'
import type { Freigabe } from '@/lib/freigabe/freigabe'
import { freigabeParameter } from '@/lib/external-jobs/job-freigabe'
import type { SourceRef } from '@/lib/external-jobs/enqueue-secretary-job'

/** Die Adresse des Originals, wenn der Job ein Volltext-Job ist; sonst null. */
export function originalUrlDesJobs(job: Pick<ExternalJob, 'correlation'>): string | null {
  const url = job.correlation?.source?.originalUrl
  if (url === undefined) return null
  if (typeof url !== 'string' || url.trim() === '') {
    throw new Error(`Volltext-Job mit ungueltiger originalUrl: ${JSON.stringify(url)}`)
  }
  return url
}

/** Reiht einen Volltext-Job fuer EINE Datei mit `original_url` ein (nur PDF in Q1). */
export async function enqueueVolltextJob(args: {
  libraryId: string
  userEmail: string
  /** Die Markdown-Datei (Traeger), nicht das Original. */
  source: SourceRef
  originalUrl: string
  targetLanguage?: string
  freigabe?: Freigabe
}): Promise<{ jobId: string }> {
  if (!args.source.name.toLowerCase().endsWith('.md')) {
    throw new Error(`Volltext ueber die Adresse gilt nur fuer Markdown-Dateien — "${args.source.name}" ist keine`)
  }
  const repo = new ExternalJobsRepository()
  const jobId = crypto.randomUUID()
  const jobSecretHash = repo.hashSecret(crypto.randomBytes(24).toString('base64url'))
  const targetLanguage = args.targetLanguage ?? 'de'
  const ohneBilder = { includeOcrImages: false, includePreviewPages: false, includeHighResPages: false }

  const job: Omit<ExternalJob, 'createdAt' | 'updatedAt'> & { steps: NonNullable<ExternalJob['steps']> } = {
    jobId,
    jobSecretHash,
    job_type: 'pdf',
    operation: 'extract',
    worker: 'secretary',
    status: 'queued',
    libraryId: args.libraryId,
    userEmail: args.userEmail,
    correlation: {
      jobId,
      libraryId: args.libraryId,
      source: {
        mediaType: 'pdf',
        mimeType: 'application/pdf',
        name: args.source.name,
        itemId: args.source.itemId,
        parentId: args.source.parentId,
        originalUrl: args.originalUrl,
      },
      // Die Start-Route und die Secretary-Anfrage lesen die Bild-Schalter HIER.
      options: { targetLanguage, extractionMethod: 'mistral_ocr', ...ohneBilder },
    },
    steps: [
      { name: 'extract_pdf', status: 'pending' },
      { name: 'transform_template', status: 'pending' },
      { name: 'ingest_rag', status: 'pending' },
    ],
    parameters: {
      targetLanguage,
      ...freigabeParameter(args.freigabe),
      phases: { extract: true, template: false, ingest: false, images: false },
      // Immer `force`: Ob ein Transkript schon da ist, prueft `stosseVolltextAn`
      // vorher selbst (`transkript_vorhanden`). Das Extract-Gate der Pipeline
      // wuerde sonst eine fruehere Transformation der Markdown-Datei
      // (`previous_job_saved`) als Beweis lesen und den Abruf still ueberspringen.
      policies: { extract: 'force', metadata: 'ignore', ingest: 'ignore' },
      extractionMethod: 'mistral_ocr',
      ...ohneBilder,
      useCache: false,
    },
  }

  await repo.create(job)
  return { jobId }
}
