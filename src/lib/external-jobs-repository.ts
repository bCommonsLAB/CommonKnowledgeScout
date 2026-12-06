/**
 * @fileoverview External Jobs Repository - MongoDB Repository for External Job Management
 * 
 * @description
 * Repository for managing external jobs in MongoDB. Handles CRUD operations, status updates,
 * job claiming, step tracking, trace logging, and ingestion management. Provides optimized
 * queries with indexes for performance. Manages job lifecycle from creation to completion.
 * 
 * @module external-jobs
 * 
 * @exports
 * - ExternalJobsRepository: Main repository class for external jobs
 * 
 * @usedIn
 * - src/lib/external-jobs-worker.ts: Worker uses repository for job claiming
 * - src/lib/external-jobs-watchdog.ts: Watchdog uses repository for status updates
 * - src/app/api/external/jobs: API routes use repository for job operations
 * - src/lib/external-jobs: Orchestration modules use repository
 * 
 * @dependencies
 * - @/lib/mongodb-service: MongoDB connection and collection access
 * - @/types/external-job: External job type definitions
 * - mongodb: MongoDB driver types
 * - crypto: Hash generation for secrets
 */

import { Collection } from 'mongodb';
import type { Filter, UpdateOptions } from 'mongodb';
import crypto from 'crypto';
import { getCollection } from '@/lib/mongodb-service';
import { startLockFreiFilter, type StartLock } from '@/lib/external-jobs/start-lock';
import { unberuehrtFilter } from '@/lib/external-jobs/job-unberuehrt-filter';
import { pickNextLibrary } from '@/lib/external-jobs/fair-share';
import { loadQueuedHeads, loadRunningCounts } from '@/lib/repositories/external-jobs-fair-share-queries';
import { currentWorkerPoolMongoMatch, getJobsWorkerPoolId } from '@/lib/env';
import { ExternalJob, ExternalJobStatus, ExternalJobStep, ExternalJobIngestionInfo } from '@/types/external-job';

/** Eine vom Reaper aufgeraeumte Karteileiche — genug, um sie zu benennen. */
export interface ReapedJob {
  jobId: string;
  jobType: string | null;
  fileName: string | null;
  /** Letztes Lebenszeichen (ISO) oder null, wenn der Zeitstempel unlesbar war. */
  lastUpdatedAt: string | null;
  /** Wie lange der Job stillstand, in ms — null bei unlesbarem Zeitstempel. */
  stillstandMs: number | null;
}

export interface ReapResult {
  reaped: number;
  ids: string[];
  details: ReapedJob[];
}

/**
 * Mongo liefert `updatedAt` je nach Schreibweg als Date, ISO-String oder Zahl.
 * Unlesbare Werte werden NICHT geraten, sondern als `null` gemeldet — ein
 * erfundenes Alter waere schlimmer als ein fehlendes.
 */
function toMillis(raw: unknown): number | null {
  if (raw instanceof Date) return raw.getTime();
  if (typeof raw === 'string' || typeof raw === 'number') {
    const ms = new Date(raw).getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

export class ExternalJobsRepository {
  private collectionName = 'external_jobs';

  private async getCollection(): Promise<Collection<ExternalJob>> {
    const col = await getCollection<ExternalJob>(this.collectionName);
    // PERFORMANCE: Stelle sicher, dass Indizes vorhanden sind (nur beim ersten Aufruf)
    try {
      await Promise.all([
        // Index auf jobId für Lookups
        col.createIndex({ jobId: 1 }, { unique: true, name: 'jobId_unique' }),
        // Index auf userEmail für User-Queries
        col.createIndex({ userEmail: 1 }, { name: 'userEmail' }),
        // Index auf status für Status-Filterung
        col.createIndex({ status: 1 }, { name: 'status' }),
        // Verbund-Indizes für häufig verwendete Query-Patterns
        // userEmail + libraryId + correlation.source.itemId (für findLatestBySourceItem)
        col.createIndex({ userEmail: 1, libraryId: 1, 'correlation.source.itemId': 1 }, { name: 'user_library_sourceItem' }),
        // userEmail + libraryId + correlation.source.name (für findLatestBySourceName)
        col.createIndex({ userEmail: 1, libraryId: 1, 'correlation.source.name': 1 }, { name: 'user_library_sourceName' }),
        // userEmail + result.savedItemId (für findLatestByResultItem)
        col.createIndex({ userEmail: 1, 'result.savedItemId': 1 }, { name: 'user_resultItem' }),
        // Status + updatedAt für Worker-Queries (claimNextQueuedJob)
        col.createIndex({ status: 1, updatedAt: 1 }, { name: 'status_updatedAt' }),
        // userEmail + updatedAt für Sortierung
        col.createIndex({ userEmail: 1, updatedAt: -1 }, { name: 'user_updatedAt_desc' }),
        // Worker-Claim / Zähler pro Pool
        col.createIndex({ status: 1, workerPoolId: 1, updatedAt: 1 }, { name: 'status_pool_updatedAt' }),
        // Neustart-Erkennung: laufende Jobs je haltendem Prozess (verwaiste-jobs.ts)
        col.createIndex({ status: 1, workerId: 1 }, { name: 'status_workerId' }),
      ]);
    } catch {
      // Fehler ignorieren (Indizes könnten bereits existieren)
    }
    return col;
  }

  hashSecret(secret: string): string {
    return crypto.createHash('sha256').update(secret).digest('hex');
  }

  async create(job: Omit<ExternalJob, 'createdAt' | 'updatedAt'>): Promise<void> {
    const col = await this.getCollection();
    const now = new Date();
    // Immer Server-Pool setzen (kein Überschreiben aus Client-Payload): verhindert Cross-App-Claims.
    const workerPoolId = getJobsWorkerPoolId();
    await col.insertOne({ ...job, workerPoolId, createdAt: now, updatedAt: now });
  }

  async setStatus(jobId: string, status: ExternalJobStatus, extra: Partial<ExternalJob> = {}): Promise<boolean> {
    const col = await this.getCollection();
    // WICHTIG:
    // Wenn ein Job erfolgreich abgeschlossen wird, dürfen alte Fehler-Flags (z.B. von einem
    // kurzzeitig abgelehnten Callback) nicht im Dokument stehen bleiben. Sonst sieht die UI/Test-Logik
    // "completed + error", was widersprüchlich ist.
    const update: Record<string, unknown> = {
      $set: { status, updatedAt: new Date(), ...extra }
    }
    if (status === 'completed') {
      // `error` komplett entfernen (nicht nur `null` setzen), damit alte Fehler nicht "kleben".
      ;(update as { $unset?: Record<string, string> }).$unset = { error: '' }
    }

    const res = await col.updateOne({ jobId }, update as unknown as Record<string, unknown>);
    // Job-Root-Span automatisch beenden
    if (status === 'completed' || status === 'failed') {
      try {
        const now = new Date();
        await col.updateOne(
          { jobId },
          { $set: { 'trace.spans.$[s].endedAt': now, 'trace.spans.$[s].status': status } },
          { arrayFilters: [ { 's.spanId': 'job', 's.endedAt': { $exists: false } } ] } as unknown as UpdateOptions
        );
      } catch {}
    }
    return res.modifiedCount > 0;
  }

  /**
   * Setzt den Status nur dann, wenn der aktuelle Status genau `expectedStatus` ist.
   *
   * WICHTIG:
   * Diese Methode dient als Idempotency-Gate (z.B. für `/start`), um doppelte Requests und
   * doppelte Enqueue/Uploads zu verhindern (race-condition safe via Mongo filter).
   */
  async setStatusIf(
    jobId: string,
    expectedStatus: ExternalJobStatus,
    status: ExternalJobStatus,
    extra: Partial<ExternalJob> = {}
  ): Promise<boolean> {
    const col = await this.getCollection()
    const update: Record<string, unknown> = {
      $set: { status, updatedAt: new Date(), ...extra },
    }
    // Gleiche "completed unsets error" Semantik wie setStatus()
    if (status === 'completed') {
      ;(update as { $unset?: Record<string, string> }).$unset = { error: '' }
    }
    const res = await col.updateOne({ jobId, status: expectedStatus }, update as unknown as Record<string, unknown>)
    return res.modifiedCount > 0
  }

  /**
   * Setzt `failed` nur, wenn die Callback-Route den Job nie angefasst hat
   * (Welle I2, Filter in `external-jobs/job-unberuehrt-filter.ts`): Status
   * `running` und kein Schritt ueber `pending` hinaus. Hat die Route
   * gearbeitet, bleibt der Endstatus bei ihr; der Aufrufer vermerkt seinen
   * Fehler dann nur im Trace. Liefert true, wenn gesetzt wurde.
   */
  async setFailedIfUntouched(jobId: string, error: NonNullable<ExternalJob['error']>): Promise<boolean> {
    const col = await this.getCollection()
    const now = new Date()
    const res = await col.updateOne(
      unberuehrtFilter(jobId) as unknown as Filter<ExternalJob>,
      { $set: { status: 'failed', updatedAt: now, error } }
    )
    if (res.modifiedCount !== 1) return false
    try {
      await col.updateOne(
        { jobId },
        { $set: { 'trace.spans.$[s].endedAt': now, 'trace.spans.$[s].status': 'failed' } },
        { arrayFilters: [ { 's.spanId': 'job', 's.endedAt': { $exists: false } } ] } as unknown as UpdateOptions
      )
      await this.traceAddEvent(jobId, {
        spanId: 'job', name: 'text_feed_failed', level: 'error', message: error.message,
        attributes: { code: error.code },
      })
    } catch {
      // Trace ist Beiwerk: der Status ist gesetzt, mehr muss nicht gelingen.
    }
    return true
  }

  async setProcess(jobId: string, processId: string): Promise<void> {
    const col = await this.getCollection();
    await col.updateOne({ jobId }, { $set: { processId, updatedAt: new Date() } });
  }

  /**
   * Setzt die Start-Sperre atomar (siehe `external-jobs/start-lock.ts`). `held` heisst: ein
   * anderer Aufruf hat den Job bereits — der Aufrufer antwortet 409 und tut nichts.
   * `ausfuehrenderProzess` (Kennung des Prozesses, in dem die Route arbeitet) wird zur
   * `workerId` des Jobs: Er, nicht der dispatchende Worker, haelt ab jetzt die Arbeit.
   */
  async acquireStartLock(jobId: string, lock: StartLock, ausfuehrenderProzess: string): Promise<'acquired' | 'held'> {
    const col = await this.getCollection();
    const now = new Date();
    const res = await col.updateOne(
      startLockFreiFilter(jobId),
      { $set: { startLock: lock, status: 'running', updatedAt: now, workerId: ausfuehrenderProzess, claimedAt: now } }
    );
    return res.modifiedCount === 1 ? 'acquired' : 'held';
  }

  /**
   * Behandelt einen Worker-Dispatch-Fehler (Worker konnte die `/start`-Route nicht erreichen).
   *
   * Verhalten:
   * - Inkrementiert `workerStartAttempts` atomar.
   * - Solange `attempts < maxAttempts` (Default 3): setzt den Job zurück auf `queued`,
   *   sodass der nächste Worker-Tick ihn erneut probiert. Schreibt ein Trace-Event
   *   `worker_start_requeued`, damit die Wiederholung im Bericht sichtbar ist.
   * - Bei `attempts >= maxAttempts`: setzt den Job auf `failed` mit dem übergebenen Fehlertext
   *   und schreibt ein Trace-Event `worker_start_giveup`.
   *
   * Race-Hinweis:
   * Wir verwenden `findOneAndUpdate` mit `$inc`, sodass selbst bei zwei parallelen Worker-Pools
   * die Versuche korrekt gezählt werden. Der Statuswechsel passiert in einem zweiten Update,
   * das den erwarteten Status (`running`) prüft, um nicht versehentlich einen bereits
   * erfolgreichen Job zurück in die Queue zu drücken.
   */
  async requeueAfterStartFailure(
    jobId: string,
    errorMessage: string,
    options: { maxAttempts?: number; reason?: string } = {}
  ): Promise<{ requeued: boolean; attempts: number; finalStatus: 'queued' | 'failed' }> {
    const maxAttempts = options.maxAttempts ?? 3;
    const reason = options.reason ?? 'fetch_failed';
    const col = await this.getCollection();
    const now = new Date();

    const updated = await col.findOneAndUpdate(
      { jobId },
      { $inc: { workerStartAttempts: 1 }, $set: { updatedAt: now } },
      { returnDocument: 'after' }
    );
    const attempts = (updated?.workerStartAttempts as number | undefined) ?? 1;

    if (attempts < maxAttempts) {
      const requeued = await col.updateOne(
        { jobId, status: 'running' },
        { $set: { status: 'queued', updatedAt: new Date() } }
      );
      try {
        await this.traceAddEvent(jobId, {
          spanId: 'job',
          name: 'worker_start_requeued',
          level: 'warn',
          message: `Worker-Dispatch fehlgeschlagen (${reason}), Versuch ${attempts}/${maxAttempts}`,
          attributes: { attempts, maxAttempts, reason, errorMessage, statusChanged: requeued.modifiedCount === 1 },
        });
      } catch {}
      return { requeued: requeued.modifiedCount === 1, attempts, finalStatus: 'queued' };
    }

    await col.updateOne(
      { jobId },
      { $set: { status: 'failed', updatedAt: new Date(), error: { code: 'worker_start_giveup', message: errorMessage, details: { attempts, maxAttempts, reason } } } }
    );
    try {
      await this.traceAddEvent(jobId, {
        spanId: 'job',
        name: 'worker_start_giveup',
        level: 'error',
        message: `Worker-Dispatch endgültig fehlgeschlagen nach ${attempts} Versuchen (${reason})`,
        attributes: { attempts, maxAttempts, reason, errorMessage },
      });
    } catch {}
    return { requeued: false, attempts, finalStatus: 'failed' };
  }

  /**
   * Stellt einen Job fuer einen Neustart zurueck in die Warteschlange (Welle C,
   * `batch_neustart`): Status `queued`, Fehler und Prozess-Id weg, Versuchs-
   * zaehler auf null — der Worker claimt ihn dann wie einen neuen Job und die
   * Start-Route laeuft wie beim Knopf im Job-Monitor. Laufende Jobs werden
   * NICHT angefasst (false); wer sie wegraeumen will, nimmt den Reaper.
   */
  async requeueForRestart(jobId: string): Promise<boolean> {
    const col = await this.getCollection();
    const res = await col.updateOne(
      { jobId, status: { $ne: 'running' } },
      {
        $set: { status: 'queued', updatedAt: new Date(), workerStartAttempts: 0 },
        $unset: { error: '', processId: '' },
      }
    );
    if (res.modifiedCount === 1) {
      await this.traceAddEvent(jobId, {
        spanId: 'job', name: 'restart_requeued', level: 'info',
        message: 'Job fuer Neustart zurueck in die Warteschlange gestellt (batch_neustart)',
      });
    }
    return res.modifiedCount === 1;
  }

  /**
   * Fortschritt einer in-process-Phase nach `job.logs` schreiben (Welle F,
   * phase-golden-set): dort liest `job_status` Phase, Fortschritt und
   * Meldung; `updatedAt` zaehlt zugleich als Lebenszeichen fuer den Reaper.
   */
  async pushLog(jobId: string, entry: { phase: string; progress?: number; message?: string }): Promise<void> {
    const col = await this.getCollection();
    const now = new Date();
    await col.updateOne(
      { jobId },
      { $set: { updatedAt: now }, $push: { logs: { timestamp: now, ...entry } } }
    );
  }

  async setResult(jobId: string, payload: ExternalJob['payload'], result: ExternalJob['result']): Promise<void> {
    const col = await this.getCollection();
    await col.updateOne(
      { jobId },
      { $set: { payload, result, updatedAt: new Date() } }
    );
  }

  async mergeParameters(jobId: string, params: Record<string, unknown>): Promise<void> {
    const col = await this.getCollection();
    const now = new Date();
    await col.updateOne(
      { jobId },
      [
        {
          $set: {
            parameters: { $mergeObjects: [ '$parameters', params ] },
            updatedAt: now
          }
        }
      ] as unknown as Record<string, unknown>
    );
  }

  /**
   * Schreibt Timing-/Diagnose-Felder für den Secretary-Service in das Job-Dokument.
   *
   * WICHTIG:
   * `mergeParameters()` ist nur ein shallow merge. Für verschachtelte Strukturen (timings.secretary.*)
   * würden wir sonst versehentlich bereits vorhandene Felder überschreiben.
   * Deshalb setzen wir hier gezielt MongoDB-Pfade via `$set`.
   */
  async setSecretaryTiming(jobId: string, patch: Record<string, unknown>): Promise<void> {
    const col = await this.getCollection()
    const now = new Date()
    const set: Record<string, unknown> = { updatedAt: now }
    for (const [k, v] of Object.entries(patch)) {
      set[`parameters.timings.secretary.${k}`] = v
    }
    await col.updateOne({ jobId }, { $set: set } as unknown as Record<string, unknown>)
  }

  /**
   * Setzt Secretary-Timing-Felder nur, wenn ein Guard-Key noch nicht existiert.
   * Damit loggen wir "first_*" Ereignisse idempotent (keine Duplikate bei Retry/Callbacks).
   */
  async setSecretaryTimingIfMissing(
    jobId: string,
    patch: Record<string, unknown>,
    guardKey: string
  ): Promise<boolean> {
    const col = await this.getCollection()
    const now = new Date()
    const set: Record<string, unknown> = { updatedAt: now }
    for (const [k, v] of Object.entries(patch)) {
      set[`parameters.timings.secretary.${k}`] = v
    }
    const res = await col.updateOne(
      { jobId, [`parameters.timings.secretary.${guardKey}`]: { $exists: false } },
      { $set: set } as unknown as Record<string, unknown>
    )
    return res.modifiedCount > 0
  }

  async initializeSteps(jobId: string, steps: ExternalJobStep[], parameters?: Record<string, unknown>): Promise<void> {
    const col = await this.getCollection();
    await col.updateOne(
      { jobId },
      { $set: { steps, updatedAt: new Date(), ...(parameters ? { parameters } : {}) } }
    );
  }

  async updateStep(jobId: string, name: string, patch: Partial<ExternalJobStep>): Promise<void> {
    const col = await this.getCollection();
    const now = new Date();
    const setObj = Object.fromEntries(Object.entries(patch).map(([k, v]) => ([`steps.$.${k}`, v])));
    const spanId = mapStepToSpanId(name);
    const setBase: Record<string, unknown> = { ...setObj, updatedAt: now };
    if (patch.status === 'running' && spanId) setBase['trace.currentSpanId'] = spanId;
    // Idempotency:
    // Doppelte Status-Transitions (z.B. duplicate callbacks / retries) sollen keine doppelten
    // Trace-Events erzeugen. Insbesondere `completed` wurde in der UI als Duplikat sichtbar.
    // Wir patchen daher nur, wenn der Step noch nicht im Zielstatus ist.
    //
    // KRITISCH (MongoDB Arrays):
    // Filter wie { 'steps.name': X, 'steps.status': { $ne: 'completed' } } können auf *verschiedene*
    // Array-Elemente matchen (kein $elemMatch) → Update wird fälschlich blockiert oder zugelassen.
    // Das kann zu genau deiner Beobachtung führen: Job wird completed (grün), aber ein Step-Span bleibt "running".
    //
    // Lösung: $elemMatch garantiert, dass name+status auf dasselbe Step-Element zutreffen.
    const elem: Record<string, unknown> = { name }
    if (patch.status === 'completed') elem.status = { $ne: 'completed' }
    if (patch.status === 'failed') elem.status = { $ne: 'failed' }
    if (patch.status === 'running') elem.status = { $ne: 'running' }

    const filter: Record<string, unknown> = { jobId, steps: { $elemMatch: elem } }
    const res = await col.updateOne(filter, { $set: setBase });
    if (res.modifiedCount === 0) {
      return
    }
    // Trace: Spans/Events automatisch synchronisieren
    try {
      const spanId = mapStepToSpanId(name);
      if (spanId && patch.status) {
        if (patch.status === 'running') {
          const parentSpanId = 'job';
          await this.traceStartSpan(jobId, { spanId, parentSpanId, name });
          await this.traceAddEvent(jobId, { spanId, name: 'step_running', attributes: { step: name } });
        } else if (patch.status === 'completed') {
          await this.traceEndSpan(jobId, spanId, 'completed', {});
          // Optionales Trace-Attribut: source aus patch.details extrahieren.
          // Lesepfad ist garantiert Property-Zugriff auf Plain-Objects, kann
          // ohne try/catch laufen. Wenn details.source kein String ist, lassen
          // wir das Attribut bewusst weg (dokumentierte Skip-Semantik fuer
          // optionale Trace-Daten — siehe no-silent-fallbacks.mdc, "explizit
          // handeln statt stillschweigend defaulten").
          const details = (patch as { details?: { source?: unknown } }).details
          const sourceAttr = typeof details?.source === 'string' ? details.source : undefined
          await this.traceAddEvent(jobId, { spanId, name: 'step_completed', attributes: { step: name, ...(sourceAttr ? { source: sourceAttr } : {}) } });
        } else if (patch.status === 'failed') {
          await this.traceEndSpan(jobId, spanId, 'failed', { reason: (patch as { error?: unknown })?.error });
          await this.traceAddEvent(jobId, { spanId, name: 'step_failed', attributes: { step: name, error: (patch as { error?: unknown })?.error } });
        }
      }
    } catch {}
  }

  async appendMeta(jobId: string, meta: Record<string, unknown>, source: string): Promise<void> {
    const col = await this.getCollection();
    const now = new Date();
    await col.updateOne(
      { jobId },
      {
        $set: { updatedAt: now },
        $push: { metaHistory: { at: now, meta, source } },
      }
    );
    // Merge cumulativeMeta (shallow)
    await col.updateOne(
      { jobId },
      [
        {
          $set: {
            cumulativeMeta: { $mergeObjects: [ '$cumulativeMeta', meta ] },
            updatedAt: now
          }
        }
      ] as unknown as Record<string, unknown>
    );
  }

  async setIngestion(jobId: string, info: ExternalJobIngestionInfo): Promise<void> {
    const col = await this.getCollection();
    await col.updateOne(
      { jobId },
      { $set: { ingestion: info, updatedAt: new Date() } }
    );
  }

  async setShadowTwinState(jobId: string, shadowTwinState: ExternalJob['shadowTwinState']): Promise<void> {
    const col = await this.getCollection();
    await col.updateOne(
      { jobId },
      { $set: { shadowTwinState, updatedAt: new Date() } }
    );
  }

  /** Wunschliste 8, W8-1: Quellkennung am Job merken (Start-Route, nach dem Lesen des Blobs). */
  async setQuellkennung(jobId: string, quellkennung: NonNullable<ExternalJob['quellkennung']>): Promise<void> {
    const col = await this.getCollection();
    await col.updateOne(
      { jobId },
      { $set: { quellkennung, updatedAt: new Date() } }
    );
  }

  async get(jobId: string): Promise<ExternalJob | null> {
    const col = await this.getCollection();
    return col.findOne({ jobId });
  }

  /**
   * Wartende und laufende Auftraege einer Art in einer Library — fuer Auftraege, von denen
   * es je Library nur einen zugleich geben soll (`teppich-auffrischung.ts`).
   */
  async findeAktive(libraryId: string, jobType: ExternalJob['job_type']): Promise<ExternalJob[]> {
    const col = await this.getCollection();
    return col
      .find({ libraryId, job_type: jobType, status: { $in: ['queued', 'running'] }, ...currentWorkerPoolMongoMatch() })
      .toArray();
  }

  async delete(jobId: string): Promise<boolean> {
    const col = await this.getCollection();
    const res = await col.deleteOne({ jobId });
    return res.deletedCount === 1;
  }

  async listByUserEmail(
    userEmail: string,
    options: { page?: number; limit?: number }
  ): Promise<{ items: ExternalJob[]; total: number; page: number; limit: number }>
  {
    const col = await this.getCollection();
    const page = Math.max(1, options.page ?? 1);
    const limit = Math.max(1, Math.min(100, options.limit ?? 20));
    const q = { userEmail, ...currentWorkerPoolMongoMatch() };
    const cursor = col
      .find(q)
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);
    const [items, total] = await Promise.all([
      cursor.toArray(),
      col.countDocuments(q)
    ]);
    return { items, total, page, limit };
  }

  async listByUserWithFilters(
    userEmail: string,
    options: {
      page?: number;
      limit?: number;
      status?: ExternalJobStatus | ExternalJobStatus[];
      batchName?: string;
      batchId?: string;
      libraryId?: string;
      q?: string;
    }
  ): Promise<{ items: ExternalJob[]; total: number; page: number; limit: number }>
  {
    const col = await this.getCollection();
    const page = Math.max(1, options.page ?? 1);
    const limit = Math.max(1, Math.min(100, options.limit ?? 20));

    const filter: Record<string, unknown> = { userEmail };
    if (options.libraryId) filter['libraryId'] = options.libraryId;
    if (options.batchId) filter['correlation.batchId'] = options.batchId;
    if (options.batchName) filter['correlation.batchName'] = options.batchName;
    if (options.status) {
      const statuses = Array.isArray(options.status) ? options.status : [options.status];
      filter['status'] = { $in: statuses };
    }
    const pool = currentWorkerPoolMongoMatch();
    if (options.q) {
      const rx = new RegExp(options.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      // $and: Pool-Match und Textsuche dürfen nicht zwei Top-Level-$or verdrängen
      filter['$and'] = [
        pool,
        {
          $or: [
            { 'correlation.source.name': rx },
            { 'correlation.source.itemId': rx },
            { jobId: rx },
          ],
        },
      ];
    } else {
      Object.assign(filter, pool);
    }

    const cursor = col
      .find(filter)
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);
    const [items, total] = await Promise.all([
      cursor.toArray(),
      col.countDocuments(filter)
    ]);
    return { items, total, page, limit };
  }

  async findLatestBySourceItem(userEmail: string, libraryId: string, sourceItemId: string): Promise<ExternalJob | null> {
    const col = await this.getCollection();
    return col.find({ userEmail, libraryId, 'correlation.source.itemId': sourceItemId, ...currentWorkerPoolMongoMatch() }).sort({ updatedAt: -1 }).limit(1).next();
  }

  async findLatestByResultItem(userEmail: string, resultItemId: string): Promise<ExternalJob | null> {
    const col = await this.getCollection();
    return col.find({ userEmail, 'result.savedItemId': resultItemId, ...currentWorkerPoolMongoMatch() }).sort({ updatedAt: -1 }).limit(1).next();
  }

  async findLatestByFileIdAuto(userEmail: string, libraryId: string, fileId: string): Promise<ExternalJob | null> {
    const col = await this.getCollection();
    // Pool-Match kann selbst $or sein — nicht mit der Datei-$or auf Root-Ebene mischen
    return col.find({
      userEmail,
      libraryId,
      $and: [
        currentWorkerPoolMongoMatch(),
        {
          $or: [
            { 'correlation.source.itemId': fileId },
            { 'result.savedItemId': fileId },
          ],
        },
      ],
    }).sort({ updatedAt: -1 }).limit(1).next();
  }

  async findLatestBySourceName(userEmail: string, libraryId: string, sourceName: string): Promise<ExternalJob | null> {
    const col = await this.getCollection();
    return col.find({ userEmail, libraryId, 'correlation.source.name': sourceName, ...currentWorkerPoolMongoMatch() }).sort({ updatedAt: -1 }).limit(1).next();
  }

  async listDistinctBatchNames(userEmail: string, libraryId?: string): Promise<string[]> {
    const col = await this.getCollection();
    const match: Record<string, unknown> = {
      userEmail,
      'correlation.batchName': { $type: 'string', $ne: '' },
      ...currentWorkerPoolMongoMatch(),
    };
    if (libraryId) match['libraryId'] = libraryId;
    const rows = await col.aggregate<{ _id: string }>([
      { $match: match },
      { $group: { _id: '$correlation.batchName' } },
      { $sort: { _id: 1 } }
    ]).toArray();
    return rows.map(r => r._id).filter((v): v is string => typeof v === 'string' && v.length > 0);
  }

  async countByStatus(
    userEmail: string,
    filters: { libraryId?: string; batchName?: string; batchId?: string }
  ): Promise<{ queued: number; running: number; completed: number; failed: number; pendingStorage: number; total: number }>
  {
    const col = await this.getCollection();
    const match: Record<string, unknown> = { userEmail, ...currentWorkerPoolMongoMatch() };
    if (filters.libraryId) match['libraryId'] = filters.libraryId;
    if (filters.batchId) match['correlation.batchId'] = filters.batchId;
    if (filters.batchName) match['correlation.batchName'] = filters.batchName;

    const rows = await col.aggregate<{ _id: string; count: number }>([
      { $match: match },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]).toArray();
    const by: Record<string, number> = Object.fromEntries(rows.map(r => [r._id, r.count]));
    const queued = by['queued'] || 0;
    const running = by['running'] || 0;
    const completed = by['completed'] || 0;
    const failed = by['failed'] || 0;
    const pendingStorage = by['pending-storage'] || 0;
    const total = queued + running + completed + failed + pendingStorage;
    return { queued, running, completed, failed, pendingStorage, total };
  }

  /**
   * Ältestes `updatedAt` unter `queued` (gleiche Filter wie Zähler), für Job-Monitor-Stall-Erkennung.
   */
  async getOldestQueuedUpdatedAt(
    userEmail: string,
    filters: { libraryId?: string; batchName?: string; batchId?: string }
  ): Promise<Date | null> {
    const col = await this.getCollection();
    const match: Record<string, unknown> = {
      userEmail,
      status: 'queued' as const,
      ...currentWorkerPoolMongoMatch(),
    };
    if (filters.libraryId) match['libraryId'] = filters.libraryId;
    if (filters.batchId) match['correlation.batchId'] = filters.batchId;
    if (filters.batchName) match['correlation.batchName'] = filters.batchName;

    const doc = await col
      .find(match)
      .sort({ updatedAt: 1 })
      .limit(1)
      .project({ updatedAt: 1 })
      .next();
    const raw = doc?.updatedAt;
    if (!raw) return null;
    if (raw instanceof Date) return raw;
    if (typeof raw === 'string' || typeof raw === 'number') return new Date(raw);
    return null;
  }

  // ---- Worker-Unterstützung ----
  /**
   * Holt den naechsten wartenden Job fuer einen freien Worker-Platz.
   *
   * Gerechte Platzvergabe je Library (Owner 20.11.2026, `external-jobs/fair-share.ts`):
   * Den Platz bekommt die Library mit den wenigsten laufenden Jobs, bei Gleichstand
   * die, die am laengsten wartet; innerhalb der Library der aelteste wartende Job.
   * Eine Library allein bekommt alle Plaetze. Nur eigener Worker-Pool.
   */
  async claimNextQueuedJob(workerId: string): Promise<ExternalJob | null> {
    const col = await this.getCollection();
    const now = new Date();
    const pool = currentWorkerPoolMongoMatch();
    // Ruhiger: keine lauten Info-Logs hier
    // Phase 1: Library waehlen (wartende Koepfe + laufende Jobs je Library)
    const [heads, running] = await Promise.all([
      loadQueuedHeads(col, pool),
      loadRunningCounts(col, pool),
    ]);
    const candidate = pickNextLibrary(heads, running);
    if (!candidate) {
      return null;
    }
    // Phase 2: Guarded Update — Filter muss Pool enthalten, sonst könnte ein anderer Pool den Job übernehmen.
    // Hat ein paralleler Claim den Job schon genommen, bleibt es wie bisher bei `null`.
    // `workerId` + `claimedAt`: welcher Prozess haelt den Job (Neustart-Erkennung, verwaiste-jobs.ts).
    const upd = await col.updateOne(
      { jobId: candidate.jobId, status: 'queued', ...pool },
      { $set: { status: 'running', updatedAt: now, workerId, claimedAt: now } }
    );
    if (upd.modifiedCount === 1) {
      const doc = await col.findOne({ jobId: candidate.jobId });
      return doc as ExternalJob | null;
    }
    return null;
  }

  async listQueued(limit: number = 50): Promise<ExternalJob[]> {
    const col = await this.getCollection();
    return col.find({ status: 'queued', ...currentWorkerPoolMongoMatch() }).sort({ updatedAt: 1 }).limit(Math.max(1, Math.min(500, limit)) ).toArray();
  }

  async countRunning(): Promise<number> {
    const col = await this.getCollection();
    return col.countDocuments({ status: 'running', ...currentWorkerPoolMongoMatch() });
  }

  /**
   * Zaehlt `running`-Jobs im aktuellen Worker-Pool, deren `updatedAt` aelter ist als `maxAgeMs`.
   *
   * Dient ausschliesslich der Diagnose (Popover): zeigt, wie viele „Zombie“-Slots aktuell die
   * globale Concurrency blockieren. Die eigentliche Bereinigung passiert in `reapStaleRunning`.
   */
  /**
   * Letzte Lebenszeichen der laufenden Jobs im Pool (Welle W8).
   *
   * Nur die Zeitstempel — daraus erkennt `pruefeNeustart`, ob alle Slots
   * GLEICHZEITIG verstummt sind (Prozess-Neustart) oder ob sie unabhaengig
   * voneinander arbeiten. Der Zaehler allein kann das nicht unterscheiden.
   */
  async runningLebenszeichen(limit: number = 50): Promise<Date[]> {
    const col = await this.getCollection();
    const rows = await col
      .find(
        { status: 'running', ...currentWorkerPoolMongoMatch() },
        { projection: { updatedAt: 1, _id: 0 } }
      )
      .limit(limit)
      .toArray();
    return rows
      .map((row) => (row as { updatedAt?: Date }).updatedAt)
      .filter((datum): datum is Date => datum instanceof Date);
  }

  async countStaleRunning(maxAgeMs: number): Promise<number> {
    if (!Number.isFinite(maxAgeMs) || maxAgeMs <= 0) return 0;
    const col = await this.getCollection();
    const cutoff = new Date(Date.now() - maxAgeMs);
    return col.countDocuments({
      status: 'running',
      updatedAt: { $lt: cutoff },
      ...currentWorkerPoolMongoMatch(),
    });
  }

  /**
   * Setzt `running`-Jobs im aktuellen Worker-Pool, deren `updatedAt` aelter ist als `maxAgeMs`,
   * auf `failed`. Schreibt ein Trace-Event `stale_running_reaped` pro Job, damit man forensisch
   * sieht, wann + von welcher Worker-Instanz aufgeraeumt wurde.
   *
   * WICHTIG (Watchdog ist In-Memory):
   * Der per-Job-Watchdog (`startWatchdog`) lebt in `globalThis.__jobWatchdog` und stirbt mit dem
   * Node-Prozess. Bei Redeploy/HMR/Crash bleiben so betroffene Jobs fuer immer in `running` und
   * blockieren die globale Concurrency (`countRunning() >= concurrency` → kein neuer Claim).
   * Dieser Reaper ist die DB-seitige Notbremse: er macht aus Karteileichen explizite Fehlschlaege.
   *
   * Race-Hinweis:
   * Updates sind atomar pro Dokument. Der Filter prueft `status: 'running'` weiterhin, falls
   * ein paralleler Callback den Job inzwischen sauber abgeschlossen haben sollte.
   *
   * `options.filter` grenzt auf User und/oder Library ein — der Hand-Reap ueber die MCP-Bruecke
   * (`jobs_aufraeumen`) raeumt damit ausschliesslich eigene Jobs. Der Worker ruft ohne Filter
   * auf und bleibt fuer den ganzen Pool zustaendig.
   */
  async reapStaleRunning(
    maxAgeMs: number,
    options: {
      workerId?: string;
      filter?: { userEmail?: string; libraryId?: string };
      /** true = von Hand ueber die MCP-Bruecke ausgeloest, nicht vom Tick-Reaper. */
      handAusgeloest?: boolean;
    } = {}
  ): Promise<ReapResult> {
    if (!Number.isFinite(maxAgeMs) || maxAgeMs <= 0) return { reaped: 0, ids: [], details: [] };
    const col = await this.getCollection();
    const now = new Date();
    const cutoff = new Date(now.getTime() - maxAgeMs);
    const pool = currentWorkerPoolMongoMatch();
    // Eingrenzung fuer den Hand-Reap ueber die MCP-Bruecke: dort darf ein Agent nur
    // SEINE eigenen Karteileichen wegraeumen. Der Worker ruft ohne Filter auf und
    // raeumt weiterhin den ganzen Pool.
    const scope: Record<string, unknown> = {};
    if (options.filter?.userEmail) scope['userEmail'] = options.filter.userEmail;
    if (options.filter?.libraryId) scope['libraryId'] = options.filter.libraryId;

    const stale = await col
      .find(
        { status: 'running', updatedAt: { $lt: cutoff }, ...pool, ...scope },
        { projection: { jobId: 1, updatedAt: 1, userEmail: 1, correlation: 1, job_type: 1, _id: 0 } }
      )
      .limit(50)
      .toArray();

    if (stale.length === 0) return { reaped: 0, ids: [], details: [] };

    // Der automatische Reaper darf den Prozess-Restart als wahrscheinlichste
    // Ursache nennen — er schlaegt erst nach seiner langen Schwelle zu. Ein
    // Hand-Reap kann mit einer viel kuerzeren Schwelle laufen; dort waere
    // dieselbe Ursache geraten, also wird sie nicht behauptet.
    const sekunden = Math.floor(maxAgeMs / 1000);
    const meldung = options.handAusgeloest
      ? `Job > ${sekunden}s in „running“ ohne Lebenszeichen — ueber die Bruecke (jobs_aufraeumen) ` +
        'auf „failed" gesetzt, um den Worker-Slot freizugeben. Der Job ist gescheitert, nicht ' +
        'erledigt: bei Bedarf neu starten.'
      : `Job > ${sekunden}s in „running“ ohne Lebenszeichen — Reaper hat ihn auf „failed“ gesetzt ` +
        '(Watchdog war wahrscheinlich durch Prozess-Restart verloren).';

    const reapedIds: string[] = [];
    const details: ReapedJob[] = [];
    for (const doc of stale) {
      const jobId = (doc as unknown as { jobId?: string }).jobId;
      const lastUpdatedRaw = (doc as unknown as { updatedAt?: unknown }).updatedAt;
      if (!jobId) continue;

      const upd = await col.updateOne(
        { jobId, status: 'running' },
        {
          $set: {
            status: 'failed',
            updatedAt: now,
            error: {
              code: 'stale_running_reaped',
              message: meldung,
              details: {
                handAusgeloest: options.handAusgeloest === true,
                reapedAtMs: now.getTime(),
                lastUpdatedAtMs:
                  lastUpdatedRaw instanceof Date
                    ? lastUpdatedRaw.getTime()
                    : typeof lastUpdatedRaw === 'string' || typeof lastUpdatedRaw === 'number'
                      ? new Date(lastUpdatedRaw).getTime()
                      : null,
                maxAgeMs,
                reaperWorkerId: options.workerId ?? null,
              },
            },
          },
        }
      );
      if (upd.modifiedCount !== 1) continue;

      reapedIds.push(jobId);
      const lastUpdatedMs = toMillis(lastUpdatedRaw);
      details.push({
        jobId,
        jobType: (doc as unknown as { job_type?: string }).job_type ?? null,
        fileName:
          (doc as unknown as { correlation?: { source?: { name?: string } } }).correlation?.source?.name ?? null,
        lastUpdatedAt: lastUpdatedMs === null ? null : new Date(lastUpdatedMs).toISOString(),
        stillstandMs: lastUpdatedMs === null ? null : now.getTime() - lastUpdatedMs,
      });

      // Job-Root-Span sauber beenden, wie in setStatus(failed)
      try {
        await col.updateOne(
          { jobId },
          { $set: { 'trace.spans.$[s].endedAt': now, 'trace.spans.$[s].status': 'failed' } },
          { arrayFilters: [ { 's.spanId': 'job', 's.endedAt': { $exists: false } } ] } as unknown as UpdateOptions
        );
      } catch {
        // Trace-Span-Cleanup ist optional — bei beschaedigtem trace-Feld nicht blockieren.
      }

      // Forensisches Trace-Event je Job — nicht abbrechen, falls trace-Pfad fehlt.
      try {
        await this.traceAddEvent(jobId, {
          spanId: 'job',
          name: 'stale_running_reaped',
          level: 'error',
          message: `Reaper: Job lief > ${Math.floor(maxAgeMs / 1000)}s ohne Update`,
          attributes: {
            maxAgeMs,
            reapedAtMs: now.getTime(),
            lastUpdatedAtMs:
              lastUpdatedRaw instanceof Date
                ? lastUpdatedRaw.getTime()
                : typeof lastUpdatedRaw === 'string' || typeof lastUpdatedRaw === 'number'
                  ? new Date(lastUpdatedRaw).getTime()
                  : null,
            reaperWorkerId: options.workerId ?? null,
          },
        });
      } catch {
        // Trace-Event ist Best-Effort — bei beschaedigtem trace-Feld nicht blockieren.
      }
    }

    return { reaped: reapedIds.length, ids: reapedIds, details };
  }

  // ---- Trace-Unterstützung ----
  async initializeTrace(jobId: string): Promise<void> {
    const col = await this.getCollection();
    const now = new Date();
    await col.updateOne(
      { jobId },
      { $set: { 'trace.spans': [ { spanId: 'job', name: 'job', status: 'running', startedAt: now } ], 'trace.events': [] } }
    );
  }

  async traceStartSpan(jobId: string, span: { spanId: string; parentSpanId?: string; name: string; phase?: number; attributes?: Record<string, unknown>; startedAt?: Date }): Promise<void> {
    const col = await this.getCollection();
    const now = new Date();
    const startedAt = span.startedAt instanceof Date ? span.startedAt : now;
    await col.updateOne(
      { jobId },
      { $push: { 'trace.spans': { spanId: span.spanId, parentSpanId: span.parentSpanId, name: span.name, phase: span.phase, status: 'running', startedAt, attributes: span.attributes || {} } }, $set: { updatedAt: now } }
    );
  }

  async traceEndSpan(jobId: string, spanId: string, status: 'completed' | 'failed' | 'skipped', attrs?: Record<string, unknown>): Promise<void> {
    const col = await this.getCollection();
    const now = new Date();
    await col.updateOne(
      { jobId },
      { $set: { 'trace.spans.$[s].endedAt': now, 'trace.spans.$[s].status': status, 'trace.spans.$[s].attributes': attrs || {} } },
      { arrayFilters: [ { 's.spanId': spanId, 's.endedAt': { $exists: false } } ] } as unknown as UpdateOptions
    );
  }

  async traceAddEvent(jobId: string, evt: { spanId?: string; name: string; level?: 'info' | 'warn' | 'error'; message?: string; attributes?: Record<string, unknown>; eventId?: string }): Promise<void> {
    const col = await this.getCollection();
    let spanId = evt.spanId;
    if (!spanId) {
      const doc = await col.findOne({ jobId }, { projection: { 'trace.currentSpanId': 1 } });
      const cur = ((doc as unknown as { trace?: { currentSpanId?: string } })?.trace?.currentSpanId) || undefined;
      if (cur) spanId = cur;
    }
    const now = new Date();
    // eindeutige, nicht-deterministische ID je Auftreten (keine De-Dupe!)
    const eventId = (evt.eventId && String(evt.eventId)) || `${now.getTime()}-${Math.random().toString(36).slice(2, 10)}`;
    await col.updateOne(
      { jobId },
      { $push: { 'trace.events': { eventId, ts: now, spanId, name: evt.name, level: evt.level || 'info', message: evt.message, attributes: evt.attributes || {} } }, $set: { updatedAt: now, ...(spanId ? { 'trace.currentSpanId': spanId } : {}) } }
    );
  }

  // DEPRECATED: Alte Logs in trace.events umlenken (Single-Source)
  async appendLog(jobId: string, entry: Record<string, unknown>): Promise<void> {
    try {
      // Replays aus dem Log-Puffer enthalten ein eigenes timestamp-Feld → nicht erneut in trace schreiben
      if (typeof (entry as { timestamp?: unknown }).timestamp === 'string') return;
      const name = typeof (entry as { phase?: unknown }).phase === 'string' ? String((entry as { phase: unknown }).phase) : (typeof (entry as { message?: unknown }).message === 'string' ? String((entry as { message: unknown }).message) : 'log');
      const msg = typeof (entry as { message?: unknown }).message === 'string' ? String((entry as { message: unknown }).message) : undefined;
      const attrs = entry;
      // Versuche, anhand der Phase den korrekten Span zu bestimmen
      const phase = typeof (entry as { phase?: unknown }).phase === 'string' ? String((entry as { phase?: unknown }).phase) : undefined;
      const spanId = mapPhaseToSpanId(phase);
      await this.traceAddEvent(jobId, { spanId, name, message: msg, attributes: attrs });
    } catch {
      // fallback: nichts
    }
  }
}

function mapStepToSpanId(name: string): 'extract' | 'template' | 'ingest' | undefined {
  if (name === 'extract_pdf' || name === 'extract_audio' || name === 'extract_video' || name === 'extract_office') return 'extract';
  if (name === 'transform_template') return 'template';
  if (name === 'ingest_rag') return 'ingest';
  return undefined;
}

function mapPhaseToSpanId(phase?: string): 'extract' | 'template' | 'ingest' | undefined {
  if (!phase) return undefined;
  const p = phase.toLowerCase();
  // Extract callbacks
  if (['callback_received', 'progress', 'request_ack', 'secretary_request_start', 'secretary_request_ack', 'secretary_request_accepted', 'postprocessing', 'initializing', 'running'].includes(p)) return 'extract';
  // Template
  if (p.startsWith('template') || p.startsWith('transform_') || ['transform_gate_plan', 'transform_meta', 'transform_meta_completed', 'transform_meta_failed', 'template_request_sent', 'template_request_ack'].includes(p)) return 'template';
  // Ingest
  if (p.startsWith('ingest') || p.startsWith('chapters') || p.startsWith('doc_meta') || p === 'indextidy') return 'ingest';
  return undefined;
}


