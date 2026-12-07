/**
 * @fileoverview Zusammengesetzte Ablaeufe der Fassade `ExternalJobsRepository` (Welle P4).
 *
 * Gelten fuer beide Umsetzungen gleich, weil sie nur die Schnittstelle
 * (`external-jobs-speicher.ts`) nutzen: Trace nach Schrittwechsel, Neuversuch
 * nach Dispatch-Fehler, Ereignisse aus dem alten Log-Weg. Inhalt unveraendert
 * aus `src/lib/external-jobs-repository.ts` vor der Welle; das Aufraeumen
 * haengender Auftraege liegt in `external-jobs-aufraeumen.ts`.
 */

import 'server-only'
import type { ExternalJobStep } from '@/types/external-job'
import type { ExternalJobsSpeicher } from './external-jobs-speicher'

export interface EreignisEingabe {
  spanId?: string
  name: string
  level?: 'info' | 'warn' | 'error'
  message?: string
  attributes?: Record<string, unknown>
  eventId?: string
}

/** Schreibt ein Trace-Ereignis; eindeutige, nicht-deterministische ID je Auftreten (keine De-Dupe). */
export async function ereignisSchreiben(s: ExternalJobsSpeicher, jobId: string, evt: EreignisEingabe): Promise<void> {
  const now = new Date()
  const eventId = (evt.eventId && String(evt.eventId)) || `${now.getTime()}-${Math.random().toString(36).slice(2, 10)}`
  await s.ereignisAnhaengen(jobId, {
    eventId, ts: now, spanId: evt.spanId, name: evt.name,
    level: evt.level || 'info', message: evt.message, attributes: evt.attributes || {},
  })
}

/** Beendet den Wurzel-Span `job`; Trace ist Beiwerk, ein Fehler hier haelt nichts auf. */
export async function jobSpanSchliessen(s: ExternalJobsSpeicher, jobId: string, status: string, jetzt: Date): Promise<void> {
  try {
    await s.spanBeenden(jobId, 'job', status, jetzt)
  } catch {
    // Trace-Span-Cleanup ist optional — bei fehlendem oder beschaedigtem trace-Feld nicht blockieren.
  }
}

export function mapStepToSpanId(name: string): 'extract' | 'template' | 'ingest' | undefined {
  if (name === 'extract_pdf' || name === 'extract_audio' || name === 'extract_video' || name === 'extract_office') return 'extract'
  if (name === 'transform_template') return 'template'
  if (name === 'ingest_rag') return 'ingest'
  return undefined
}

export function mapPhaseToSpanId(phase?: string): 'extract' | 'template' | 'ingest' | undefined {
  if (!phase) return undefined
  const p = phase.toLowerCase()
  // Extract callbacks
  if (['callback_received', 'progress', 'request_ack', 'secretary_request_start', 'secretary_request_ack', 'secretary_request_accepted', 'postprocessing', 'initializing', 'running'].includes(p)) return 'extract'
  // Template
  if (p.startsWith('template') || p.startsWith('transform_') || ['transform_gate_plan', 'transform_meta', 'transform_meta_completed', 'transform_meta_failed', 'template_request_sent', 'template_request_ack'].includes(p)) return 'template'
  // Ingest
  if (p.startsWith('ingest') || p.startsWith('chapters') || p.startsWith('doc_meta') || p === 'indextidy') return 'ingest'
  return undefined
}

/** Spans und Ereignisse nach einem Schrittwechsel (`updateStep`). */
export async function schrittTraceNachziehen(s: ExternalJobsSpeicher, jobId: string, name: string, patch: Partial<ExternalJobStep>): Promise<void> {
  const spanId = mapStepToSpanId(name)
  if (!spanId || !patch.status) return
  if (patch.status === 'running') {
    await s.spanStarten(jobId, { spanId, parentSpanId: 'job', name, phase: undefined, attributes: {}, startedAt: new Date() }, new Date())
    await ereignisSchreiben(s, jobId, { spanId, name: 'step_running', attributes: { step: name } })
  } else if (patch.status === 'completed') {
    await s.spanBeenden(jobId, spanId, 'completed', new Date(), {})
    // Optionales Trace-Attribut: source aus patch.details, nur wenn es ein String ist
    // (dokumentierte Skip-Semantik fuer optionale Trace-Daten, no-silent-fallbacks).
    const details = (patch as { details?: { source?: unknown } }).details
    const sourceAttr = typeof details?.source === 'string' ? details.source : undefined
    await ereignisSchreiben(s, jobId, { spanId, name: 'step_completed', attributes: { step: name, ...(sourceAttr ? { source: sourceAttr } : {}) } })
  } else if (patch.status === 'failed') {
    const error = (patch as { error?: unknown }).error
    await s.spanBeenden(jobId, spanId, 'failed', new Date(), { reason: error })
    await ereignisSchreiben(s, jobId, { spanId, name: 'step_failed', attributes: { step: name, error } })
  }
}

/**
 * Worker-Dispatch-Fehler: Versuche hochzaehlen; unter `maxAttempts` zurueck auf
 * `queued` (nur wenn noch `running`), sonst `failed` mit `worker_start_giveup`.
 */
export async function nachStartfehlerEinreihen(
  s: ExternalJobsSpeicher,
  jobId: string,
  errorMessage: string,
  options: { maxAttempts?: number; reason?: string },
): Promise<{ requeued: boolean; attempts: number; finalStatus: 'queued' | 'failed' }> {
  const maxAttempts = options.maxAttempts ?? 3
  const reason = options.reason ?? 'fetch_failed'
  const attempts = (await s.startVersuchZaehlen(jobId, new Date())) ?? 1

  if (attempts < maxAttempts) {
    const requeued = await s.statusSetzen(jobId, 'queued', {}, new Date(), 'running')
    try {
      await ereignisSchreiben(s, jobId, {
        spanId: 'job', name: 'worker_start_requeued', level: 'warn',
        message: `Worker-Dispatch fehlgeschlagen (${reason}), Versuch ${attempts}/${maxAttempts}`,
        attributes: { attempts, maxAttempts, reason, errorMessage, statusChanged: requeued },
      })
    } catch {
      // Trace ist Beiwerk: die Wiederholung ist eingereiht.
    }
    return { requeued, attempts, finalStatus: 'queued' }
  }

  await s.statusSetzen(jobId, 'failed', {
    error: { code: 'worker_start_giveup', message: errorMessage, details: { attempts, maxAttempts, reason } },
  }, new Date())
  try {
    await ereignisSchreiben(s, jobId, {
      spanId: 'job', name: 'worker_start_giveup', level: 'error',
      message: `Worker-Dispatch endgültig fehlgeschlagen nach ${attempts} Versuchen (${reason})`,
      attributes: { attempts, maxAttempts, reason, errorMessage },
    })
  } catch {
    // Trace ist Beiwerk: der Status ist gesetzt.
  }
  return { requeued: false, attempts, finalStatus: 'failed' }
}

/** DEPRECATED-Weg `appendLog`: Logeintrag als Trace-Ereignis (Single-Source). */
export function logAlsEreignis(entry: Record<string, unknown>): EreignisEingabe | null {
  // Replays aus dem Log-Puffer enthalten ein eigenes timestamp-Feld → nicht erneut in trace schreiben
  if (typeof entry.timestamp === 'string') return null
  const phase = typeof entry.phase === 'string' ? entry.phase : undefined
  const message = typeof entry.message === 'string' ? entry.message : undefined
  const name = phase ?? message ?? 'log'
  // Versuche, anhand der Phase den korrekten Span zu bestimmen
  return { spanId: mapPhaseToSpanId(phase), name, message, attributes: entry }
}
