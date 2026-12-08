/**
 * @fileoverview Bild-Jobs (Bildanalyse) programmatisch einreihen.
 *
 * @description
 * Bruecken-Luecke aus Welle K2 (29.11.2026): Die Bildanalyse war nur aus der
 * Oberflaeche startbar, `quelle_erschliessen` wies Bilder ab — ihr Verbrauch
 * liess sich ueber die Bruecke nicht messen. Hier entsteht dieselbe Job-Form
 * wie in `/api/pipeline/process` fuer Bilder: kein Extract, die Start-Route
 * schickt das Binary mit der Vorlage an den Image-Analyzer des Secretary
 * (synchron) und speichert das Ergebnis als Transformation.
 * Der Speicher des Secretary bleibt aus: Die Start-Route liest
 * `correlation.options.useCache` und nimmt ohne Angabe `false`.
 * Eigene Datei neben `enqueue-markdown-job.ts` (200-Zeilen-Regel).
 *
 * @module external-jobs
 */

import crypto from 'crypto'
import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import type { ExternalJob } from '@/types/external-job'
import type { SourceRef } from './enqueue-secretary-job'
import { getMimeTypeFromFileName } from '@/lib/shadow-twin/file-kind'
import type { Freigabe } from '@/lib/freigabe/freigabe'
import { freigabeParameter } from './job-freigabe'

export type ImageJob = Omit<ExternalJob, 'createdAt' | 'updatedAt'> & {
  steps: NonNullable<ExternalJob['steps']>
}

interface ImageJobArgs {
  libraryId: string
  userEmail: string
  source: SourceRef
  /** Pflicht: Ohne Vorlage gibt es bei Bildern nichts zu tun (kein Transkript). */
  template: string
  /** LLM-Modell fuer die Bildanalyse (siehe enqueue-document-job). */
  llmModel?: string
  targetLanguage?: string
  /** Template-Gate uebergehen (`policies.metadata: 'force'`), wie bei Markdown. */
  erzwingen?: boolean
  /** E16/F2: entschiedene Freigabe der Datei (Bruecke: `freigabeDerQuelle`); fehlt sie, entscheidet die Start-Route. */
  freigabe?: Freigabe
  /** Welle I: Ingest ist ein bewusster Schritt — der Aufrufer entscheidet. */
  ingest: boolean
}

/** Reiner Builder (unit-testbar) — Form der Pipeline-Route fuer Bilder. */
export function buildSourceImageJob(args: ImageJobArgs & { jobId: string; jobSecretHash: string }): ImageJob {
  const template = args.template.trim()
  if (!template) throw new Error('template ist Pflicht fuer die Bildanalyse')
  // Nennt der Speicher keinen Typ, gilt der aus der Dateiendung; sonst Fehler.
  const mimeType = args.source.mimeType?.trim() || getMimeTypeFromFileName(args.source.name)
  if (!mimeType || !mimeType.startsWith('image/')) {
    throw new Error(`"${args.source.name}" hat keinen Bild-MIME-Typ (${mimeType || 'leer'}) — Bildanalyse nicht moeglich`)
  }
  const llmModel = args.llmModel?.trim() || undefined
  const targetLanguage = args.targetLanguage ?? 'de'
  return {
    jobId: args.jobId,
    jobSecretHash: args.jobSecretHash,
    job_type: 'image',
    operation: 'extract',
    worker: 'secretary',
    status: 'queued',
    libraryId: args.libraryId,
    userEmail: args.userEmail,
    correlation: {
      jobId: args.jobId,
      libraryId: args.libraryId,
      source: {
        mediaType: 'image',
        mimeType,
        name: args.source.name,
        itemId: args.source.itemId,
        parentId: args.source.parentId,
      },
      options: { targetLanguage },
    },
    steps: [
      { name: 'extract_image', status: 'pending' },
      { name: 'transform_template', status: 'pending' },
      { name: 'ingest_rag', status: 'pending' },
    ],
    parameters: {
      targetLanguage,
      template,
      ...(llmModel ? { llmModel } : {}),
      ...freigabeParameter(args.freigabe),
      phases: { extract: false, template: true, ingest: args.ingest },
      policies: { extract: 'ignore', metadata: args.erzwingen === true ? 'force' : 'do', ingest: args.ingest ? 'do' : 'ignore' },
    },
  }
}

/** Reiht den Job ein; die Start-Route laedt das Bild selbst. */
export async function enqueueSourceImageJob(args: ImageJobArgs): Promise<{ jobId: string }> {
  const repo = new ExternalJobsRepository()
  const jobId = crypto.randomUUID()
  const jobSecretHash = repo.hashSecret(crypto.randomBytes(24).toString('base64url'))
  await repo.create(buildSourceImageJob({ ...args, jobId, jobSecretHash }))
  return { jobId }
}
