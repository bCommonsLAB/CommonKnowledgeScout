/**
 * @fileoverview Job fuer eine vorgelegte Antwort einreihen (Bruecke: transformation_vorlegen).
 *
 * @description
 * Derselbe Template-auf-Text-Job wie bei `transformation_starten` auf einer
 * Markdown-Quelle — mit zwei Unterschieden: Der Job traegt die Marke
 * `vorgelegt` (Modell des Agenten, Fingerabdruck der Antwort), und der
 * Text-Feed bringt neben dem Transkript die Antwort mit. Die Callback-Route
 * ruft dann kein Sprachmodell, sondern prueft und verarbeitet die Antwort.
 *
 * Das Template-Gate wird immer uebergangen (`erzwingen`): Wer eine Antwort
 * vorlegt, will sie geschrieben sehen — sonst liefe die Arbeit des Agenten
 * still ins Leere, wenn schon eine Transformation liegt.
 *
 * @module external-jobs/vorgelegt
 */

import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import type { Freigabe } from '@/lib/freigabe/freigabe'
import { buildTemplateOnTextJob, newJobIdentity, type SourceRef } from '@/lib/external-jobs/enqueue-secretary-job'
import { fuettereTextImHintergrund } from '@/lib/external-jobs/text-feed'
import { fingerabdruck, pruefeModell } from './vorgelegte-antwort'

export async function reiheVorgelegteAntwortEin(args: {
  libraryId: string
  userEmail: string
  source: SourceRef
  template: string
  targetLanguage?: string
  freigabe?: Freigabe
  ingest: boolean
  extractedText: string
  /** Die vorgelegte Antwort als JSON-Text. */
  antwortJson: string
  modell: string
  kurzAnnehmen: boolean
}): Promise<{ jobId: string }> {
  if (!args.extractedText.trim()) throw new Error('Transkript ist leer — nichts, worauf sich die Antwort stützen könnte')
  const modell = pruefeModell(args.modell)
  const repo = new ExternalJobsRepository()
  const { jobId, jobSecret, jobSecretHash } = newJobIdentity(repo)
  const job = buildTemplateOnTextJob({
    jobId, jobSecretHash,
    libraryId: args.libraryId, userEmail: args.userEmail, source: args.source,
    template: args.template, targetLanguage: args.targetLanguage, freigabe: args.freigabe, ingest: args.ingest,
    erzwingen: true,
    vorgelegt: { modell, antwortFingerabdruck: fingerabdruck(args.antwortJson), kurzAnnehmen: args.kurzAnnehmen },
  })
  await repo.create(job)
  // Kein `await`: wie enqueueTemplateOnTextJob — die jobId kommt sofort, der Fortschritt steht im Job.
  void fuettereTextImHintergrund({ jobId, jobSecret, extractedText: args.extractedText, vorgelegteAntwort: args.antwortJson })
  return { jobId }
}
