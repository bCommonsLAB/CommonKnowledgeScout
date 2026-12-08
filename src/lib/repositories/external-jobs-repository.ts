/**
 * @fileoverview Repository der Auftraege des Workers (`external_jobs`).
 *
 * Fassade der Domaene (P4, `library-lebenszyklus.plan.md` §11.8). Namen und
 * Signaturen wie vor der Welle, als die Klasse in `src/lib/external-jobs-repository.ts`
 * lag (die Datei reicht sie heute nur weiter). Die Daten liegen je nach
 * `KS_DB_MODE` in MongoDB oder PostgreSQL/PGlite; Schnittstelle in
 * `external-jobs-speicher.ts`, Wahl der Umsetzung, Lesen und Worker-Zugriffe
 * in `external-jobs-repository-basis.ts`, Ablaeufe aus mehreren Zugriffen in
 * `external-jobs-ablaeufe.ts` und `external-jobs-aufraeumen.ts`.
 *
 * Genutzt von Worker, Watchdog, den Routen unter `api/external/jobs` und den
 * Phasen unter `src/lib/external-jobs/`.
 */

import 'server-only'
import crypto from 'crypto'
import { getJobsWorkerPoolId } from '@/lib/env'
import type { StartLock } from '@/lib/external-jobs/start-lock'
import type { ExternalJob, ExternalJobIngestionInfo, ExternalJobStatus, ExternalJobStep } from '@/types/external-job'
import { verlangeEigeneAuftraege } from './auftraege-der-library'
import {
  ereignisSchreiben, jobSpanSchliessen, logAlsEreignis, mapStepToSpanId, nachStartfehlerEinreihen, schrittTraceNachziehen,
  type EreignisEingabe,
} from './external-jobs-ablaeufe'
import { ExternalJobsRepositoryBasis } from './external-jobs-repository-basis'

export type { ReapedJob, ReapResult } from './external-jobs-aufraeumen'

/** Schreiben und Trace; Lesen und Worker-Zugriffe erbt die Klasse (`external-jobs-repository-basis.ts`). */
export class ExternalJobsRepository extends ExternalJobsRepositoryBasis {
  hashSecret(secret: string): string {
    return crypto.createHash('sha256').update(secret).digest('hex')
  }

  async create(job: Omit<ExternalJob, 'createdAt' | 'updatedAt'>): Promise<void> {
    // H4: Fuer eine verbundene Library wirft das laut, statt still lokal anzulegen.
    await verlangeEigeneAuftraege(job.libraryId, 'Einen neuen Auftrag anlegen')
    const now = new Date()
    // Immer Server-Pool setzen (kein Überschreiben aus Client-Payload): verhindert Cross-App-Claims.
    await (await this.speicher()).anlegen({ ...job, workerPoolId: getJobsWorkerPoolId(), createdAt: now, updatedAt: now })
  }

  /** Bei `completed` faellt ein alter `error` weg; bei Endstatus wird der Span `job` beendet. */
  async setStatus(jobId: string, status: ExternalJobStatus, extra: Partial<ExternalJob> = {}): Promise<boolean> {
    const s = await this.speicher()
    const geaendert = await s.statusSetzen(jobId, status, extra, new Date())
    if (status === 'completed' || status === 'failed') await jobSpanSchliessen(s, jobId, status, new Date())
    return geaendert
  }

  /** Idempotenz-Tor (z. B. `/start`): setzt nur, wenn der Status genau `expectedStatus` ist. */
  async setStatusIf(jobId: string, expectedStatus: ExternalJobStatus, status: ExternalJobStatus, extra: Partial<ExternalJob> = {}): Promise<boolean> {
    return (await this.speicher()).statusSetzen(jobId, status, extra, new Date(), expectedStatus)
  }

  /** `failed` nur, wenn die Callback-Route den Job nie angefasst hat (Welle I2). */
  async setFailedIfUntouched(jobId: string, error: NonNullable<ExternalJob['error']>): Promise<boolean> {
    const s = await this.speicher()
    const now = new Date()
    if (!(await s.fehlschlagWennUnberuehrt(jobId, error, now))) return false
    try {
      await s.spanBeenden(jobId, 'job', 'failed', now)
      await ereignisSchreiben(s, jobId, { spanId: 'job', name: 'text_feed_failed', level: 'error', message: error.message, attributes: { code: error.code } })
    } catch {
      // Trace ist Beiwerk: der Status ist gesetzt, mehr muss nicht gelingen.
    }
    return true
  }

  async setProcess(jobId: string, processId: string): Promise<void> {
    await (await this.speicher()).felderSetzen(jobId, { processId }, new Date())
  }

  /** Start-Sperre (`external-jobs/start-lock.ts`); `held`: ein anderer Aufruf hat den Job. */
  async acquireStartLock(jobId: string, lock: StartLock, ausfuehrenderProzess: string): Promise<'acquired' | 'held'> {
    return (await (await this.speicher()).startSperreSetzen(jobId, lock, ausfuehrenderProzess, new Date())) ? 'acquired' : 'held'
  }

  async requeueAfterStartFailure(jobId: string, errorMessage: string, options: { maxAttempts?: number; reason?: string } = {}): Promise<{ requeued: boolean; attempts: number; finalStatus: 'queued' | 'failed' }> {
    return nachStartfehlerEinreihen(await this.speicher(), jobId, errorMessage, options)
  }

  /** Neustart (`batch_neustart`): zurueck in die Warteschlange; laufende Jobs nicht (false). */
  async requeueForRestart(jobId: string): Promise<boolean> {
    const s = await this.speicher()
    const ok = await s.fuerNeustartEinreihen(jobId, new Date())
    if (ok) {
      await ereignisSchreiben(s, jobId, { spanId: 'job', name: 'restart_requeued', level: 'info', message: 'Job fuer Neustart zurueck in die Warteschlange gestellt (batch_neustart)' })
    }
    return ok
  }

  /** Fortschritt einer in-process-Phase nach `job.logs`; zaehlt als Lebenszeichen. */
  async pushLog(jobId: string, entry: { phase: string; progress?: number; message?: string }): Promise<void> {
    await (await this.speicher()).logAnhaengen(jobId, entry, new Date())
  }

  async setResult(jobId: string, payload: ExternalJob['payload'], result: ExternalJob['result']): Promise<void> {
    await (await this.speicher()).felderSetzen(jobId, { payload, result }, new Date())
  }

  async mergeParameters(jobId: string, params: Record<string, unknown>): Promise<void> {
    await (await this.speicher()).parameterMischen(jobId, params, new Date())
  }

  /** Timing-Felder unter `parameters.timings.secretary` (gezielte Pfade, kein flaches Mischen). */
  async setSecretaryTiming(jobId: string, patch: Record<string, unknown>): Promise<void> {
    await (await this.speicher()).secretaryZeitenSetzen(jobId, patch, new Date())
  }

  /** Wie `setSecretaryTiming`, aber nur, wenn `guardKey` fehlt („first_*“ idempotent). */
  async setSecretaryTimingIfMissing(jobId: string, patch: Record<string, unknown>, guardKey: string): Promise<boolean> {
    return (await this.speicher()).secretaryZeitenSetzen(jobId, patch, new Date(), guardKey)
  }

  async initializeSteps(jobId: string, steps: ExternalJobStep[], parameters?: Record<string, unknown>): Promise<void> {
    await (await this.speicher()).felderSetzen(jobId, { steps, ...(parameters ? { parameters } : {}) }, new Date())
  }

  /** Doppelte Statuswechsel (Callbacks, Wiederholungen) erzeugen keine doppelten Trace-Ereignisse. */
  async updateStep(jobId: string, name: string, patch: Partial<ExternalJobStep>): Promise<void> {
    const s = await this.speicher()
    if (!(await s.schrittAendern(jobId, name, patch, mapStepToSpanId(name), new Date()))) return
    try {
      await schrittTraceNachziehen(s, jobId, name, patch)
    } catch {
      // Trace-Abgleich ist Beiwerk: der Schritt ist geaendert.
    }
  }

  async appendMeta(jobId: string, meta: Record<string, unknown>, source: string): Promise<void> {
    await (await this.speicher()).metaAnhaengen(jobId, meta, source, new Date())
  }

  async setIngestion(jobId: string, info: ExternalJobIngestionInfo): Promise<void> {
    await (await this.speicher()).felderSetzen(jobId, { ingestion: info }, new Date())
  }

  async setShadowTwinState(jobId: string, shadowTwinState: ExternalJob['shadowTwinState']): Promise<void> {
    await (await this.speicher()).felderSetzen(jobId, { shadowTwinState }, new Date())
  }

  /** Wunschliste 8, W8-1: Quellkennung am Job merken (Start-Route, nach dem Lesen des Blobs). */
  async setQuellkennung(jobId: string, quellkennung: NonNullable<ExternalJob['quellkennung']>): Promise<void> {
    await (await this.speicher()).felderSetzen(jobId, { quellkennung }, new Date())
  }

  // ---- Trace-Unterstützung ----
  async initializeTrace(jobId: string): Promise<void> {
    await (await this.speicher()).traceAnlegen(jobId, new Date())
  }

  async traceStartSpan(jobId: string, span: { spanId: string; parentSpanId?: string; name: string; phase?: number; attributes?: Record<string, unknown>; startedAt?: Date }): Promise<void> {
    const now = new Date()
    const startedAt = span.startedAt instanceof Date ? span.startedAt : now
    const { spanId, parentSpanId, name, phase } = span
    await (await this.speicher()).spanStarten(jobId, { spanId, parentSpanId, name, phase, startedAt, attributes: span.attributes || {} }, now)
  }

  async traceEndSpan(jobId: string, spanId: string, status: 'completed' | 'failed' | 'skipped', attrs?: Record<string, unknown>): Promise<void> {
    await (await this.speicher()).spanBeenden(jobId, spanId, status, new Date(), attrs || {})
  }

  async traceAddEvent(jobId: string, evt: EreignisEingabe): Promise<void> {
    await ereignisSchreiben(await this.speicher(), jobId, evt)
  }

  /** DEPRECATED: Alte Logs in trace.events umlenken (Single-Source); Fehler werden verschluckt wie bisher. */
  async appendLog(jobId: string, entry: Record<string, unknown>): Promise<void> {
    try {
      const evt = logAlsEreignis(entry)
      if (evt) await this.traceAddEvent(jobId, evt)
    } catch {
      // Altweg: ein verlorener Log-Eintrag haelt die Pipeline nicht auf.
    }
  }
}
