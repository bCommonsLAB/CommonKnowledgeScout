export type ExternalJobStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'pending-storage';

/**
 * Storage-Bereich, in dem ein Job arbeitet (ADR-0004 II, Welle III):
 * - 'archive': Owner-Archiv via getServerProvider (Default; fehlendes Feld = Legacy-Job).
 * - 'inbox': Quarantaene via getInboxProvider — die Pipeline laeuft off-target
 *   (kein Mongo-Shadow-Twin, kein RAG-Ingest; Publikation bleibt W5).
 */
export type ExternalJobProviderScope = 'archive' | 'inbox';

export interface ExternalJobCorrelationSource {
  itemId?: string;
  parentId?: string;
  mediaType?: string; // e.g. 'pdf'
  mimeType?: string;
  name?: string;
  /**
   * Welle Q1 (Volltext ueber die Adresse): Die Quelle ist eine Markdown-Datei
   * mit `original_url`; das Original wird ueber diese Adresse nur in den
   * Arbeitsspeicher geladen statt ueber `itemId` aus dem Speicher. Das
   * Transkript haengt am Twin von `itemId` (bestehender Schluessel).
   */
  originalUrl?: string;
}

export interface ExternalJobCorrelation {
  jobId: string;
  libraryId: string;
  source?: ExternalJobCorrelationSource;
  options?: Record<string, unknown>;
  batchId?: string;
  batchName?: string;
}

export interface ExternalJobPayloadMeta {
  // secretary/process payload fields (subset)
  extracted_text?: string;
  // Neu: Link-basiert statt große Base64-Blobs
  images_archive_url?: string;
  // Alt (deprecated): Wird nicht mehr persistiert
  images_archive_data?: string;
  images_archive_filename?: string;
  metadata?: Record<string, unknown>;
}

export interface ExternalJobResultRefs {
  savedItemId?: string;
  savedItems?: string[];
}

export interface ExternalJobLogEntry {
  timestamp: Date;
  phase?: string;
  progress?: number; // 0..100
  message?: string;
  details?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ExternalJobStep {
  name: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  startedAt?: Date;
  endedAt?: Date;
  durationMs?: number;
  details?: Record<string, unknown>;
  error?: { message: string; code?: string; details?: Record<string, unknown> };
}

export interface ExternalJobIngestionInfo {
  vectorsUpserted?: number;
  index?: string;
  namespace?: string;
  upsertAt?: Date;
}

/**
 * Shadow-Twin-State für MongoDB (nur IDs und Namen, keine vollständigen StorageItem-Objekte)
 */
export interface ExternalJobShadowTwinState {
  baseItem: { id: string; metadata: { name: string } };
  transformed?: { id: string; metadata: { name: string } };
  transcriptFiles?: Array<{ id: string; metadata: { name: string } }>;
  shadowTwinFolderId?: string;
  mediaFiles?: Array<{ id: string; metadata: { name: string } }>;
  analysisTimestamp: number;
  analysisError?: string;
  /** Verarbeitungsstatus des Shadow-Twins */
  processingStatus?: 'pending' | 'processing' | 'ready' | 'error';
}

export interface ExternalJob {
  jobId: string;
  jobSecretHash: string; // sha256 of secret
  job_type: 'pdf' | 'audio' | 'video' | 'image' | 'text' | 'translation' | 'doc-relations' | string;
  operation: 'extract' | 'transcribe' | 'transform' | 'summarize' | 'translate' | 'recompute' | string;
  worker: 'secretary' | string;
  status: ExternalJobStatus;
  /**
   * App-/Worker-Pool (siehe `JOBS_WORKER_POOL_ID`). Nur Prozesse mit derselben ID claimen den Job.
   * Fehlt das Feld im Dokument, gilt Pool `default` (Legacy).
   */
  workerPoolId?: string;
  /**
   * Anzahl bisheriger Versuche, den Job vom Worker an die `/start`-Route zu dispatchen.
   * Wird inkrementiert, wenn der Worker-fetch in ein Timeout läuft oder netzwerkseitig scheitert.
   * Ab `JOBS_WORKER_START_MAX_ATTEMPTS` (Default 3) wird der Job endgültig als `failed` markiert.
   * Bei jedem erfolgreichen Aufruf der `/start`-Route bleibt das Feld unverändert (resetten würde Race-Conditions provozieren).
   */
  workerStartAttempts?: number;
  /**
   * Start-Sperre der `/start`-Route (siehe `external-jobs/start-lock.ts`): gesetzt, sobald die
   * Route den Job angenommen hat. Ein zweiter Start erhaelt 409, solange der Job nicht `failed` ist.
   */
  startLock?: import('@/lib/external-jobs/start-lock').StartLock;
  /**
   * Kennung des Prozesses, der den Job haelt (`prozessKennung`, gesetzt beim Claim und in der
   * Start-Route). Hat sie keinen frischen Herzschlag mehr, ist der Job verwaist
   * (`external-jobs/verwaiste-jobs.ts`). Fehlt bei Altbestand.
   */
  workerId?: string;
  /** Zeitpunkt, zu dem `workerId` gesetzt wurde. */
  claimedAt?: Date;
  /** Wie oft der Job nach dem Tod seines Prozesses neu eingereiht wurde. */
  restartRequeues?: number;
  libraryId: string;
  userEmail: string;
  /**
   * Provider-Weiche der Pipeline (siehe ExternalJobProviderScope).
   * Fehlt das Feld, gilt 'archive' (Legacy-Jobs vor Welle III).
   */
  providerScope?: ExternalJobProviderScope;
  correlation: ExternalJobCorrelation;
  processId?: string;
  payload?: ExternalJobPayloadMeta;
  result?: ExternalJobResultRefs;
  logs?: ExternalJobLogEntry[];
  steps?: ExternalJobStep[];
  parameters?: Record<string, unknown>;
  cumulativeMeta?: Record<string, unknown>;
  metaHistory?: Array<{ at: Date; meta: Record<string, unknown>; source: string }>;
  ingestion?: ExternalJobIngestionInfo;
  shadowTwinState?: ExternalJobShadowTwinState; // Neu: Shadow-Twin-State beim Job-Start berechnet
  /**
   * Wunschliste 8, W8-1: Quellkennung (SHA-256, Groesse, Zeitpunkt) aus dem Blob,
   * den die Start-Route an den Secretary schickt. Beim Abschluss wird sie ans
   * Twin-Dokument geschrieben (`finalize-completion.ts`). Fehlt bei Jobs, die
   * die Quelle nicht lesen (Text-Feed, Uebersetzung, Recompute).
   */
  quellkennung?: import('@/lib/shadow-twin/quellkennung').Quellkennung;
  createdAt: Date;
  updatedAt: Date;
  error?: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}


