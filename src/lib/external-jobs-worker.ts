/**
 * @fileoverview External Jobs Worker - Background Worker for Processing External Jobs
 * 
 * @description
 * Singleton worker that processes queued external jobs in the background. Polls MongoDB
 * for queued jobs, claims them atomically, and triggers job execution via API routes.
 * Supports configurable concurrency and polling interval. Auto-starts on server initialization
 * unless explicitly disabled.
 * 
 * @module external-jobs
 * 
 * @exports
 * - ExternalJobsWorker: Singleton worker instance
 * 
 * @usedIn
 * - src/instrumentation.ts: Auto-starts worker on server initialization
 * - src/app/api/external/jobs/worker/route.ts: Worker status endpoint
 * 
 * @dependencies
 * - @/lib/external-jobs-repository: Job repository for claiming jobs
 * - @/lib/debug/logger: Logging utilities
 * - @/lib/env: Environment helpers for base URL
 */

import { sendeWebsiteMeldungenBeiBedarf } from '@/lib/website/website-meldung';
import { ExternalJobsRepository } from '@/lib/external-jobs-repository';
import { FileLogger } from '@/lib/debug/logger';
import { reaktionAufAntwort, reaktionAufFehler } from '@/lib/external-jobs/dispatch-reaktion';
import { getJobsWorkerPoolId, getPublicAppUrl } from '@/lib/env'
import { schnappschussBeiBedarf } from '@/lib/speicher/schnappschuss-automatik'
import { herzschlagSchwellen, prozessKennung, starteHerzschlag } from '@/lib/external-jobs/worker-herzschlag'
import { maxNeuEinreihungen, raeumeVerwaisteJobs } from '@/lib/external-jobs/verwaiste-jobs'

type WorkerState = 'stopped' | 'running';

interface WorkerStats {
  startedAt?: number;
  lastTickAt?: number;
  processed: number;
  errors: number;
  /** Anzahl Karteileichen, die der Reaper bisher auf `failed` gesetzt hat. */
  reaped: number;
  /** Zeitstempel des letzten Reaper-Laufs (auch wenn 0 Karteileichen). */
  lastReapAt?: number;
}

const DEFAULT_REAPER_MAX_AGE_MS = 30 * 60 * 1000;
const DEFAULT_REAPER_EVERY_N_TICKS = 10;

class ExternalJobsWorkerSingleton {
  private static instance: ExternalJobsWorkerSingleton | null = null;
  private state: WorkerState = 'stopped';
  private intervalId: NodeJS.Timeout | null = null;
  private readonly intervalMs: number = Number(process.env.JOBS_WORKER_INTERVAL_MS || '2000');
  private readonly concurrency: number = Number(process.env.JOBS_WORKER_CONCURRENCY || '3');
  /**
   * Hartes Timeout für den `fetch()` an `/api/external/jobs/[jobId]/start`.
   * Die Start-Route arbeitet den Job SYNCHRON ab — das Timeout muss laenger sein als eine
   * ganze Transformation. Befund 11.10.2026 (Owner): mit 60 s brach der Worker bei einer
   * 53 000-Zeichen-Transformation (105 s) ab, reihte den Job neu ein und startete ihn parallel
   * ein zweites Mal — doppelte LLM-Kosten, Artefakt doppelt geschrieben, Endstatus „failed"
   * trotz fertigem Ergebnis. Default jetzt 5 Minuten; konfigurierbar via `JOBS_WORKER_START_TIMEOUT_MS`.
   */
  private readonly startFetchTimeoutMs: number = Number(process.env.JOBS_WORKER_START_TIMEOUT_MS || '300000');
  /**
   * Maximale Wiederhol-Versuche, bevor der Job bei wiederholtem Worker-Dispatch-Fehler endgültig fehlschlägt.
   * Default 3 — schützt gegen kurzzeitige HMR-/Compile-Hänger im Dev-Modus.
   */
  private readonly startMaxAttempts: number = Number(process.env.JOBS_WORKER_START_MAX_ATTEMPTS || '3');
  /**
   * Maximales Alter (ms), ab dem ein `running`-Job vom Reaper als Karteileiche markiert wird.
   * Hintergrund: Der per-Job-Watchdog ist in-process (`global.__jobWatchdog`) und stirbt mit
   * dem Node-Prozess. Bei Redeploy/HMR/Crash bleiben so Jobs fuer immer in `running` und
   * blockieren die globale Concurrency. Default 30 Min — auch lang laufende Jobs (PDF/Audio)
   * geben in der Praxis innerhalb dieser Zeit mindestens ein Update (steps/progress).
   * Konfigurierbar via `JOBS_WORKER_REAPER_MAX_AGE_MS`.
   */
  private readonly reaperMaxAgeMs: number =
    Number(process.env.JOBS_WORKER_REAPER_MAX_AGE_MS || String(DEFAULT_REAPER_MAX_AGE_MS));
  /** Alle wievielen Ticks der Reaper laufen soll (Mongo schonen). Default 10 Ticks (~20 s). */
  private readonly reaperEveryNTicks: number =
    Number(process.env.JOBS_WORKER_REAPER_EVERY_N_TICKS || String(DEFAULT_REAPER_EVERY_N_TICKS));
  private tickCounter: number = 0;
  private stats: WorkerStats = { processed: 0, errors: 0, reaped: 0 };
  /** Kennung dieses Prozesses — dieselbe, die die Start-Route und der Herzschlag nutzen. */
  private readonly workerId: string = prozessKennung();

  static getInstance(): ExternalJobsWorkerSingleton {
    if (!this.instance) this.instance = new ExternalJobsWorkerSingleton();
    return this.instance;
  }

  getStatus(): {
    state: WorkerState;
    stats: WorkerStats;
    intervalMs: number;
    concurrency: number;
    workerId: string;
    jobsWorkerPoolId: string;
    reaperMaxAgeMs: number;
    reaperEveryNTicks: number;
  } {
    return {
      state: this.state,
      stats: { ...this.stats },
      intervalMs: this.intervalMs,
      concurrency: this.concurrency,
      workerId: this.workerId,
      jobsWorkerPoolId: getJobsWorkerPoolId(),
      reaperMaxAgeMs: this.reaperMaxAgeMs,
      reaperEveryNTicks: this.reaperEveryNTicks,
    };
  }

  /** Pool-Schwelle (ms), ab der ein `running`-Job als „stale“ gilt. Lesbar fuer API-Routen. */
  getReaperMaxAgeMs(): number {
    return this.reaperMaxAgeMs;
  }

  start(): void {
    if (this.state === 'running') return;
    this.state = 'running';
    this.stats.startedAt = Date.now();
    try {
      starteHerzschlag();
    } catch (err) {
      // Ohne Herzschlag gelten die Jobs dieses Prozesses anderen Instanzen als verwaist — laut melden.
      FileLogger.error('jobs-worker', 'Herzschlag nicht gestartet', { err: err instanceof Error ? err.message : String(err), workerId: this.workerId });
    }
    this.intervalId = setInterval(() => { void this.tick(); }, this.intervalMs);
    // Minimal: nur Start/Stop protokollieren
    FileLogger.info('jobs-worker', 'Worker gestartet', { intervalMs: this.intervalMs, concurrency: this.concurrency, workerId: this.workerId });
  }

  stop(): void {
    if (this.intervalId) clearInterval(this.intervalId);
    this.intervalId = null;
    this.state = 'stopped';
    FileLogger.info('jobs-worker', 'Worker gestoppt', { workerId: this.workerId });
  }

  /**
   * Triggert sofort einen Tick, um wartende Jobs ohne Verzoegerung zu verarbeiten.
   * Startet den Worker automatisch, wenn er nicht laeuft.
   */
  async tickNow(): Promise<void> {
    // Worker starten falls nicht laeuft
    if (this.state !== 'running') {
      this.start();
    }
    // Sofort einen Tick ausfuehren
    await this.tick();
  }

  private async raeumeVerwaiste(): Promise<void> {
    try {
      const ergebnis = await raeumeVerwaisteJobs({
        eigeneWorkerId: this.workerId,
        totNachMs: herzschlagSchwellen().totNachMs,
        maxNeuEinreihungen: maxNeuEinreihungen(),
      });
      if (ergebnis.neuEingereiht.length > 0 || ergebnis.aufgegeben.length > 0) {
        FileLogger.warn('jobs-worker', 'Verwaiste Jobs nach Neustart behandelt', { ...ergebnis, workerId: this.workerId });
      }
    } catch (err) {
      FileLogger.error('jobs-worker', 'Neustart-Erkennung fehlgeschlagen (Tick laeuft weiter)', {
        err: err instanceof Error ? err.message : String(err),
        workerId: this.workerId,
      });
    }
  }

  private async tick(): Promise<void> {
    if (this.state !== 'running') return;
    this.stats.lastTickAt = Date.now();
    this.tickCounter += 1;
    try {
      // Keine lauten Tick-Logs mehr
      const repo = new ExternalJobsRepository();
      const baseUrl = getPublicAppUrl();

      // Neustart-Erkennung: beim ersten Tick und dann im Takt des Reapers verwaiste Jobs
      // (Prozess ohne Herzschlag) neu einreihen — VOR dem Reaper und der Platzpruefung.
      if (this.tickCounter === 1 || this.tickCounter % Math.max(1, this.reaperEveryNTicks) === 0) {
        await this.raeumeVerwaiste();
      }
      // Reaper: alle N Ticks Karteileichen aufraeumen (statt jeden Tick → Mongo schonen).
      // Laeuft VOR der Concurrency-Pruefung, damit ein erfolgreicher Reap im selben Tick
      // wieder Slots freigibt.
      if (this.reaperMaxAgeMs > 0 && this.tickCounter % Math.max(1, this.reaperEveryNTicks) === 0) {
        try {
          const result = await repo.reapStaleRunning(this.reaperMaxAgeMs, { workerId: this.workerId });
          this.stats.lastReapAt = Date.now();
          if (result.reaped > 0) {
            this.stats.reaped += result.reaped;
            FileLogger.warn('jobs-worker', 'Reaper hat Karteileichen aufgeraeumt', {
              reaped: result.reaped,
              ids: result.ids,
              maxAgeMs: this.reaperMaxAgeMs,
              workerId: this.workerId,
            });
          }
        } catch (reapErr) {
          FileLogger.error('jobs-worker', 'Reaper-Fehler (Tick laeuft trotzdem weiter)', {
            err: reapErr instanceof Error ? reapErr.message : String(reapErr),
            workerId: this.workerId,
          });
        }
      }
      // Welle K6: einmal im Monat die Groessen der Sammlungen festhalten. Gedrosselt
      // (hoechstens stuendlich geprueft), idempotent je Monat, wirft nie.
      void schnappschussBeiBedarf();
      // Teil B (25.12.2026): gesammelte Mails an Owner, die ein Neustart liegen liess.
      sendeWebsiteMeldungenBeiBedarf();
      const tickId = (typeof crypto !== 'undefined' && 'randomUUID' in crypto)
        ? (crypto as unknown as { randomUUID: () => string }).randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Worker': 'true',
        'X-Worker-Id': this.workerId,
        'X-Worker-Tick-Id': tickId,
      };
      const internalToken = process.env.INTERNAL_TEST_TOKEN || '';
      if (internalToken) headers['X-Internal-Token'] = internalToken;

      // Diagnose-Ausgaben entfernen – Konsole ruhig halten

      // Globale Concurrency erzwingen: Anzahl currently running respektieren
      const runningNow = await repo.countRunning();
      const availableSlots = Math.max(0, this.concurrency - runningNow);
      if (availableSlots <= 0) {
        // keine laute Ausgabe
        return;
      }

      // Atomare Claims in Concurrency-Schleifen vermeiden Doppelstarts
      const workers = Array.from({ length: availableSlots }).map(async () => {
        let claimed: Awaited<ReturnType<typeof repo.claimNextQueuedJob>> = null;
        try {
          claimed = await repo.claimNextQueuedJob(this.workerId);
          if (!claimed) return;
          
          FileLogger.info('jobs-worker', 'Job gefunden und wird gestartet', {
            jobId: claimed.jobId,
            jobType: claimed.job_type,
            extractionMethod: (claimed.correlation?.options as { extractionMethod?: string } | undefined)?.extractionMethod,
            workerId: this.workerId
          });
          
          // Trace: Worker-Dispatch als Event
          try { await repo.traceAddEvent(claimed.jobId, { name: 'worker_dispatch', attributes: { workerId: this.workerId } }); } catch {}
          
          // Start-Route triggert die zentrale Ausführung
          const startUrl = `${baseUrl}/api/external/jobs/${claimed.jobId}/start`;
          const startRequestId = (typeof crypto !== 'undefined' && 'randomUUID' in crypto)
            ? (crypto as unknown as { randomUUID: () => string }).randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
          FileLogger.info('jobs-worker', 'Starte Job über Start-Route', {
            jobId: claimed.jobId,
            url: startUrl,
            extractionMethod: (claimed.correlation?.options as { extractionMethod?: string } | undefined)?.extractionMethod,
            tickId,
            startRequestId,
          });
          
          const startHeaders = { ...headers, 'X-Start-Request-Id': startRequestId }
          // Hartes Timeout via AbortController.
          // Ohne dieses Timeout würden wir auf den undici-Default (300 s headersTimeout) warten,
          // bevor wir überhaupt erfahren, dass der `/start`-Handler hängt.
          // Mit AbortController scheitert der fetch nach `startFetchTimeoutMs` mit `AbortError`.
          const startController = new AbortController();
          const startTimeoutHandle = setTimeout(() => startController.abort(), this.startFetchTimeoutMs);
          const fetchStartedAt = Date.now();
          let startResponse: Response;
          try {
            startResponse = await fetch(startUrl, { method: 'POST', headers: startHeaders, signal: startController.signal });
          } finally {
            clearTimeout(startTimeoutHandle);
          }
          const fetchElapsedMs = Date.now() - fetchStartedAt;

          FileLogger.info('jobs-worker', 'Start-Route Antwort erhalten', {
            jobId: claimed.jobId,
            status: startResponse.status,
            statusText: startResponse.statusText,
            ok: startResponse.ok,
            elapsedMs: fetchElapsedMs,
            timeoutMs: this.startFetchTimeoutMs,
          });
          
          if (reaktionAufAntwort(startResponse.status) === 'laeuft_schon') {
            // Die Route hat den Job schon (Start-Sperre). Unser Aufruf war ein Doppelstart -
            // nichts markieren, nichts einreihen; der laufende Aufruf setzt den Endstatus.
            FileLogger.warn('jobs-worker', 'Start-Route lehnt Doppelstart ab (409) - Job laeuft bereits', { jobId: claimed.jobId });
            try {
              await repo.traceAddEvent(claimed.jobId, {
                spanId: 'job', name: 'worker_dispatch_rejected', level: 'warn',
                message: 'Start-Route: Job laeuft bereits (409) - kein zweiter Lauf',
                attributes: { workerId: this.workerId, startRequestId },
              });
            } catch {}
            return;
          }

          if (!startResponse.ok) {
            const errorText = await startResponse.text().catch(() => 'Keine Fehlermeldung');
            FileLogger.error('jobs-worker', 'Start-Route Fehler', {
              jobId: claimed.jobId,
              status: startResponse.status,
              statusText: startResponse.statusText,
              errorText
            });
            
            // Job als failed markieren, da Start-Route einen Fehler zurückgegeben hat
            try {
              let errorMessage = `Start-Route Fehler: ${startResponse.status} ${startResponse.statusText}`;
              // Nennt die Start-Route einen eigenen Code (z. B. `original_http_status` beim
              // Volltext), bleibt er am Job stehen statt `start_route_<status>` (Abnahme 20.12.2026).
              let errorCode = `start_route_${startResponse.status}`;
              try {
                const errorData = JSON.parse(errorText);
                if (typeof errorData === 'object' && errorData?.error) {
                  errorMessage = String(errorData.error);
                }
                if (typeof errorData === 'object' && typeof errorData?.errorCode === 'string' && errorData.errorCode.length > 0) {
                  errorCode = errorData.errorCode;
                }
              } catch {
                // Fehlertext ist kein JSON - verwende Originaltext
                if (errorText && errorText !== 'Keine Fehlermeldung') {
                  errorMessage = errorText;
                }
              }
              
              await repo.setStatus(claimed.jobId, 'failed', {
                error: { 
                  code: errorCode,
                  message: errorMessage 
                }
              });
            } catch (statusError) {
              FileLogger.error('jobs-worker', 'Fehler beim Markieren des Jobs als failed', {
                jobId: claimed.jobId,
                error: statusError instanceof Error ? statusError.message : String(statusError)
              });
            }
            
            throw new Error(`Start-Route Fehler: ${startResponse.status} ${startResponse.statusText} - ${errorText}`);
          }
          
          const startData = await startResponse.json().catch(() => ({}));
          FileLogger.info('jobs-worker', 'Start-Route erfolgreich', {
            jobId: claimed.jobId,
            responseData: startData
          });
          
          this.stats.processed += 1;
        } catch (err) {
          this.stats.errors += 1;
          const errMsg = err instanceof Error ? err.message : String(err);
          const errName = err instanceof Error ? err.name : 'UnknownError';
          // AbortError = unser Timeout hat zugeschlagen. Andere Fehler aus der fetch-Phase
          // (DNS, TCP-Reset, ECONNREFUSED) kommen als `TypeError: fetch failed` mit `cause`.
          const isAbort = errName === 'AbortError';
          // `cause` aus undici aufdecken — sonst sehen wir nur "fetch failed".
          const cause = err && typeof err === 'object' && 'cause' in err ? (err as { cause?: unknown }).cause : undefined;
          const causeMessage = cause instanceof Error ? cause.message : (cause ? String(cause) : undefined);
          const causeCode = cause && typeof cause === 'object' && 'code' in cause ? String((cause as { code?: unknown }).code) : undefined;

          FileLogger.error('jobs-worker', isAbort ? 'Worker-Dispatch Timeout' : 'Worker-Dispatch Fehler', {
            jobId: claimed?.jobId,
            err: errMsg,
            errName,
            causeMessage,
            causeCode,
            timeoutMs: this.startFetchTimeoutMs,
            stack: err instanceof Error ? err.stack : undefined,
          });

          // Wenn wir keinen claim haben, ist der Fehler nicht jobspezifisch — nichts zu requeuen.
          if (!claimed) return;

          if (reaktionAufFehler(err) === 'losgelassen') {
            // Befund 11.10.2026: Unser Warten ist abgelaufen, aber die Route arbeitet den Job
            // synchron weiter. Neu einreihen hiesse: denselben Job parallel ein zweites Mal
            // starten (doppelte LLM-Kosten, Artefakt doppelt, Endstatus failed trotz Ergebnis).
            // Also loslassen. Ob der Job wirklich haengt, bewacht der Watchdog der Start-Route.
            FileLogger.warn('jobs-worker', 'Dispatch losgelassen - Start-Route arbeitet weiter, kein Neustart', {
              jobId: claimed.jobId, timeoutMs: this.startFetchTimeoutMs,
            });
            try {
              await repo.traceAddEvent(claimed.jobId, {
                spanId: 'job', name: 'worker_dispatch_detached', level: 'warn',
                message: `Worker wartet nach ${Math.round(this.startFetchTimeoutMs / 1000)} s nicht laenger - der Job laeuft in der Start-Route weiter`,
                attributes: { workerId: this.workerId, timeoutMs: this.startFetchTimeoutMs },
              });
            } catch {}
            return;
          }

          // Worker konnte die `/start`-Route nicht erreichen → Requeue mit Versuchszähler.
          // Das schützt gegen kurzlebige Hänger (Next-HMR-Compile, kurzfristige Mongo-/DNS-Probleme),
          // gibt aber nach `startMaxAttempts` Versuchen sauber auf, statt endlos zu loopen.
          try {
            const reason = isAbort ? 'fetch_timeout' : (causeCode || 'fetch_failed');
            const detailedMessage = causeMessage ? `${errMsg} (cause: ${causeMessage})` : errMsg;
            const result = await repo.requeueAfterStartFailure(claimed.jobId, detailedMessage, {
              maxAttempts: this.startMaxAttempts,
              reason,
            });
            FileLogger.warn('jobs-worker', 'Requeue-Entscheidung getroffen', {
              jobId: claimed.jobId,
              attempts: result.attempts,
              maxAttempts: this.startMaxAttempts,
              finalStatus: result.finalStatus,
              reason,
            });
          } catch (requeueErr) {
            FileLogger.error('jobs-worker', 'Konnte Requeue/Failed-Update nicht durchführen', {
              jobId: claimed.jobId,
              error: requeueErr instanceof Error ? requeueErr.message : String(requeueErr),
            });
          }
        }
      });

      await Promise.all(workers);
      // Ende ohne Info-Log
    } catch (err) {
      this.stats.errors += 1;
      FileLogger.error('jobs-worker', 'Tick-Ausnahme', { err: err instanceof Error ? err.message : String(err) });
    }
  }
}

/**
 * DEV/HMR-SICHERHEIT:
 * In `next dev` kann ein Modul durch Hot-Reload mehrfach evaluiert werden.
 * Wenn dabei neue Singleton-Instanzen entstehen, laufen mehrere Intervalle parallel.
 *
 * Lösung: Singleton-Instanz auf `globalThis` pinnen (pro Node-Prozess).
 */
const globalWorkerKey = '__commonKnowledgeScoutExternalJobsWorker__'
const g = globalThis as unknown as Record<string, unknown>
const existing = g[globalWorkerKey] as ExternalJobsWorkerSingleton | undefined
export const ExternalJobsWorker: ExternalJobsWorkerSingleton =
  existing || (g[globalWorkerKey] = ExternalJobsWorkerSingleton.getInstance()) as ExternalJobsWorkerSingleton

// Auto‑Start: Standardmäßig läuft der Worker immer, außer explizit deaktiviert
try {
  const auto = String(process.env.JOBS_WORKER_AUTOSTART || 'true').toLowerCase();
  if (auto !== 'false') ExternalJobsWorker.start();
} catch {}
















