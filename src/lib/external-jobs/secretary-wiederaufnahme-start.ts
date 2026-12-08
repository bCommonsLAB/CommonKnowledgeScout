/**
 * @fileoverview Wiederaufnahme in der Start-Route (aus PR #598, Welle T2).
 *
 * Bindeglied zwischen `secretary-wiederaufnahme.ts` und der Start-Route, damit
 * diese nur zwei Aufrufe bekommt:
 * - `gemerktenAuftragAbholen` vor dem Senden: holt ein Ergebnis, das der
 *   Secretary fuer diesen Auftrag schon hat oder gerade erarbeitet, und gibt es
 *   an die eigene Rueckruf-Route weiter wie der normale direkte Weg.
 * - `auftragsnummerMerken` / `ergebnisAngekommen` um den Strom herum.
 *
 * Jeder Ausgang steht im Protokoll des Auftrags (`secretary_wiederaufnahme`).
 * Der Merker bleibt stehen, bis die Rueckruf-Route das Ergebnis angenommen hat;
 * scheitert sie, kann der naechste Start es noch einmal abholen.
 */
import type { ExternalJob } from '@/types/external-job'
import { FileLogger } from '@/lib/debug/logger'
import { mapSSEResultToCallbackBody, postToSelfCallback } from './offline-callback'
import type { ProgressCallback } from './secretary-sse-client'
import type { SecretaryUrlConfig } from './secretary-url'
import {
  secretaryAuftragWiederaufnehmen,
  secretaryBasis,
  WIEDERAUFNAHME_VERGESSEN,
  wiederaufnahmeMerken,
} from './secretary-wiederaufnahme'

/** Was die Start-Route dafuer vom Auftrags-Speicher braucht. */
export interface WiederaufnahmeSpeicher {
  setSecretaryTiming(jobId: string, patch: Record<string, unknown>): Promise<void>
  traceAddEvent(jobId: string, ereignis: { spanId: string; name: string; attributes: Record<string, unknown> }): Promise<void>
  updateStep(jobId: string, name: string, patch: { status: 'running'; startedAt: Date }): Promise<void>
}

export interface AbholenEingaben {
  jobId: string
  job: Pick<ExternalJob, 'parameters' | 'job_type'>
  repo: WiederaufnahmeSpeicher
  override: SecretaryUrlConfig
  extractStepName: string
  onProgress: ProgressCallback
}

async function protokoll(repo: WiederaufnahmeSpeicher, jobId: string, attributes: Record<string, unknown>): Promise<void> {
  await repo.traceAddEvent(jobId, { spanId: 'preprocess', name: 'secretary_wiederaufnahme', attributes })
}

/** Merkt die Nummer aus dem 202 des Secretary (direkter Weg). */
export async function auftragsnummerMerken(repo: WiederaufnahmeSpeicher, jobId: string, secretaryJobId: string, override: SecretaryUrlConfig): Promise<void> {
  await repo.setSecretaryTiming(jobId, wiederaufnahmeMerken(secretaryJobId, secretaryBasis(override)))
}

/** Vergisst die Nummer, wenn die Rueckruf-Route das Ergebnis angenommen hat. */
export async function ergebnisAngekommen(repo: WiederaufnahmeSpeicher, jobId: string, angenommen: boolean): Promise<void> {
  if (angenommen) await repo.setSecretaryTiming(jobId, { ...WIEDERAUFNAHME_VERGESSEN })
}

/**
 * `abgeholt: true` heisst: Ergebnis ist an der Rueckruf-Route, nicht neu
 * senden. `false`: neu senden (Grund steht im Protokoll, wenn es einen Merker gab).
 * Wirft, wenn der Secretary nicht erreichbar ist oder der Strom abbricht.
 */
export async function gemerktenAuftragAbholen(e: AbholenEingaben): Promise<{ abgeholt: true; secretaryJobId: string } | { abgeholt: false }> {
  const ergebnis = await secretaryAuftragWiederaufnehmen(e.job, e.override, e.onProgress)
  if (ergebnis.art === 'neu') {
    if (ergebnis.grund !== 'keiner') {
      await protokoll(e.repo, e.jobId, { ergebnis: 'neu-senden', grund: ergebnis.grund, secretaryJobId: ergebnis.secretaryJobId })
      await e.repo.setSecretaryTiming(e.jobId, { ...WIEDERAUFNAHME_VERGESSEN })
      FileLogger.info('secretary-wiederaufnahme', 'Gemerkter Auftrag nicht abholbar, sende neu', { jobId: e.jobId, grund: ergebnis.grund })
    }
    return { abgeholt: false }
  }
  await e.repo.updateStep(e.jobId, e.extractStepName, { status: 'running', startedAt: new Date() })
  await protokoll(e.repo, e.jobId, { ergebnis: 'abgeholt', secretaryJobId: ergebnis.secretaryJobId })
  const antwort = await postToSelfCallback(e.jobId, mapSSEResultToCallbackBody(ergebnis.results, e.job.job_type))
  if (!antwort.ok) {
    FileLogger.error('secretary-wiederaufnahme', 'Abgeholtes Ergebnis von der Rückruf-Route nicht angenommen', { jobId: e.jobId, status: antwort.status })
  }
  await ergebnisAngekommen(e.repo, e.jobId, antwort.ok)
  return { abgeholt: true, secretaryJobId: ergebnis.secretaryJobId }
}
