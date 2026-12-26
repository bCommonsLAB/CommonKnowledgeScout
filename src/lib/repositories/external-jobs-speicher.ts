/**
 * @fileoverview Schnittstelle der Domaene `external_jobs` (Welle P4).
 *
 * Zwei Umsetzungen: MongoDB (`external-jobs-mongo*.ts`; Server) und SQL
 * (`external-jobs-sql*.ts`; PostgreSQL/PGlite). Fassade ist
 * `external-jobs-repository.ts` (Klasse `ExternalJobsRepository`, Namen und
 * Signaturen wie vor der Welle); die Wahl trifft `src/lib/db/umsetzung.ts`.
 *
 * Die Schnittstelle enthaelt nur die Zugriffe auf die Datenhaltung. Was aus
 * mehreren Zugriffen besteht (Trace nach einem Statuswechsel, Neuversuch nach
 * einem Dispatch-Fehler, Aufraeumen haengender Auftraege), liegt in der
 * Fassade und gilt fuer beide Umsetzungen gleich.
 *
 * Ein- und Ausgaben sind einfache Daten ohne MongoDB- oder Drizzle-Typen
 * (Zielbild Betriebsarten §11, Leitplanke 1). Der Pool (`JOBS_WORKER_POOL_ID`)
 * kommt als Kennung herein; die Umsetzung legt ihn auf ihre Abfragen.
 * Zeitpunkte (`jetzt`) setzt die Fassade.
 */

import 'server-only'
import type { StartLock } from '@/lib/external-jobs/start-lock'
import type { InhaltErgebnis } from './external-jobs-inhalt'
import type { ExternalJob, ExternalJobLogEntry, ExternalJobStatus, ExternalJobStep } from '@/types/external-job'

export interface JobFehler {
  code: string
  message: string
  details?: Record<string, unknown>
}

/** Filter der Auftragsliste eines Nutzers (`listByUserWithFilters`). */
export interface JobListenFilter {
  libraryId?: string
  batchId?: string
  batchName?: string
  status?: ExternalJobStatus[]
  /** Teiltext in Quellname, Quell-ID oder Auftrags-ID, ohne Ruecksicht auf Gross-/Kleinschreibung. */
  q?: string
}

export type JobZaehlFilter = Pick<JobListenFilter, 'libraryId' | 'batchId' | 'batchName'>

/** Woran der juengste Auftrag eines Nutzers gesucht wird. */
export type NeuesterJobSuche =
  | { nach: 'quelle-id'; libraryId: string; itemId: string }
  | { nach: 'quelle-name'; libraryId: string; name: string }
  | { nach: 'ergebnis-id'; itemId: string }
  | { nach: 'datei-id'; libraryId: string; fileId: string }

/** Ein laufender Auftrag ohne Lebenszeichen seit dem Stichtag. */
export interface StillstandKandidat {
  jobId: string
  /** Letztes `updatedAt`, so wie es gespeichert ist (MongoDB kennt Altbestand als Text oder Zahl). */
  updatedAt: Date | string | number | null
  jobType: string | null
  fileName: string | null
}

export interface SpanStart {
  spanId: string
  parentSpanId?: string
  name: string
  phase?: number
  attributes: Record<string, unknown>
  startedAt: Date
}

export interface TraceEreignis {
  eventId: string
  ts: Date
  /** Fehlt er, gilt der aktuelle Span des Auftrags (`trace.currentSpanId`). */
  spanId?: string
  name: string
  level: 'info' | 'warn' | 'error'
  message?: string
  attributes: Record<string, unknown>
}

/** Anlegen, Aendern und Loeschen eines Auftrags. */
export interface JobSchreibSpeicher {
  anlegen(job: ExternalJob): Promise<void>
  loeschen(jobId: string): Promise<boolean>
  /** Setzt Felder der obersten Ebene und `updatedAt`. */
  felderSetzen(jobId: string, felder: Partial<ExternalJob>, jetzt: Date): Promise<void>
  /**
   * Setzt Status, `updatedAt` und `extra`; bei `completed` faellt `error` weg.
   * Mit `erwartet` nur, wenn der Status genau so ist. true, wenn geaendert.
   */
  statusSetzen(jobId: string, status: ExternalJobStatus, extra: Partial<ExternalJob>, jetzt: Date, erwartet?: ExternalJobStatus): Promise<boolean>
  /** `failed` nur, wenn der Auftrag laeuft und kein Schritt ueber `pending` hinaus ist (`job-unberuehrt-filter.ts`). */
  fehlschlagWennUnberuehrt(jobId: string, error: JobFehler, jetzt: Date): Promise<boolean>
  /** Start-Sperre setzen (frei: keine Sperre oder Status `failed`), Status `running`; true, wenn gesetzt. */
  startSperreSetzen(jobId: string, lock: StartLock, prozess: string, jetzt: Date): Promise<boolean>
  /** Zaehlt `workerStartAttempts` hoch; der neue Wert oder null, wenn es den Auftrag nicht gibt. */
  startVersuchZaehlen(jobId: string, jetzt: Date): Promise<number | null>
  /** Nicht laufende Auftraege zurueck auf `queued`, Fehler und Prozess weg, Versuche 0. */
  fuerNeustartEinreihen(jobId: string, jetzt: Date): Promise<boolean>
  logAnhaengen(jobId: string, eintrag: Omit<ExternalJobLogEntry, 'timestamp'>, jetzt: Date): Promise<void>
  /** Flaches Mischen in `parameters`. */
  parameterMischen(jobId: string, params: Record<string, unknown>, jetzt: Date): Promise<void>
  /** Felder unter `parameters.timings.secretary`; mit `nurWennFehlt` nur, wenn dieser Schluessel fehlt. */
  secretaryZeitenSetzen(jobId: string, patch: Record<string, unknown>, jetzt: Date, nurWennFehlt?: string): Promise<boolean>
  /**
   * Aendert den ersten Schritt `name`, der noch nicht im Zielstatus des Patches
   * ist; bei `running` mit `spanId` wird das der aktuelle Span. true, wenn geaendert.
   */
  schrittAendern(jobId: string, name: string, patch: Partial<ExternalJobStep>, spanId: string | undefined, jetzt: Date): Promise<boolean>
  /** Haengt an `metaHistory` an und mischt flach in `cumulativeMeta`. */
  metaAnhaengen(jobId: string, meta: Record<string, unknown>, source: string, jetzt: Date): Promise<void>
}

/** Trace eines Auftrags (Spans und Ereignisse). */
export interface JobTraceSpeicher {
  /** Ein laufender Span `job`, keine Ereignisse. */
  traceAnlegen(jobId: string, jetzt: Date): Promise<void>
  spanStarten(jobId: string, span: SpanStart, jetzt: Date): Promise<void>
  /**
   * Beendet die offenen Spans `spanId`; ohne `attributes` bleiben deren
   * Attribute. Wirft, wenn der Auftrag keine Span-Liste hat (wie MongoDB).
   */
  spanBeenden(jobId: string, spanId: string, status: string, jetzt: Date, attributes?: Record<string, unknown>): Promise<void>
  ereignisAnhaengen(jobId: string, ereignis: TraceEreignis): Promise<void>
}

/** Lesen fuer Oberflaeche, Bruecke und Pipeline. */
export interface JobLeseSpeicher {
  holen(jobId: string): Promise<ExternalJob | null>
  /** Wartende und laufende Auftraege einer Art in einer Library (im Pool). */
  aktiveFinden(libraryId: string, jobType: string, pool: string): Promise<ExternalJob[]>
  /** Neueste zuerst. */
  liste(userEmail: string, filter: JobListenFilter, seite: { skip: number; limit: number }, pool: string): Promise<{ items: ExternalJob[]; total: number }>
  neuester(userEmail: string, suche: NeuesterJobSuche, pool: string): Promise<ExternalJob | null>
  /** Nicht leere Batch-Namen, aufsteigend. */
  batchNamen(userEmail: string, libraryId: string | undefined, pool: string): Promise<string[]>
  /** Zahl der Auftraege je Status. */
  zaehleNachStatus(userEmail: string, filter: JobZaehlFilter, pool: string): Promise<Record<string, number>>
  aeltesteWartende(userEmail: string, filter: JobZaehlFilter, pool: string): Promise<Date | null>
}

/** Zugriffe des Workers. */
export interface JobWorkerSpeicher {
  /**
   * Nimmt den naechsten wartenden Auftrag nach der gerechten Platzvergabe
   * (`external-jobs/fair-share.ts`) und setzt ihn auf `running`. null, wenn
   * keiner wartet oder ein gleichzeitiger Zugriff ihn schon hat.
   */
  naechstenHolen(workerId: string, pool: string, jetzt: Date): Promise<ExternalJob | null>
  /** Aelteste zuerst. */
  wartende(limit: number, pool: string): Promise<ExternalJob[]>
  zaehleLaufende(pool: string): Promise<number>
  lebenszeichenLaufender(limit: number, pool: string): Promise<Date[]>
  zaehleStillstehende(cutoff: Date, pool: string): Promise<number>
  stillstehendeFinden(cutoff: Date, pool: string, eingrenzung: { userEmail?: string; libraryId?: string }, limit: number): Promise<StillstandKandidat[]>
}

/** Laufender Auftrag, dessen haltender Prozess vielleicht tot ist (`external-jobs/verwaiste-jobs.ts`). */
export interface VerwaistKandidat {
  jobId: string
  workerId: string
  job_type: string
  operation?: string
  restartRequeues?: number
}

/** Schluessel eines verwaisten Jobs: nur treffen, solange er noch `running` bei der toten `workerId` ist. */
export interface VerwaistSchluessel {
  jobId: string
  workerId: string
}

/** Ein Auftrag zu einer Quelle, ohne seine Inhalte (bewusstes Loeschen, `src/lib/quelle-loeschen/`). */
export interface AuftragZurQuelle {
  jobId: string
  status: string
  sourceId: string
  name?: string
}

export interface QuelleMitInhalt {
  sourceId: string
  name: string | null
  zuletzt: Date
}

/** Wartung (`external-jobs-wartung-repo.ts`): verwaiste Auftraege, Neustart. */
export interface JobWartungSpeicher {
  /** Laufende Auftraege des Pools mit fremder `workerId`, geholt vor `cutoff` (hoechstens 50). */
  verwaisteKandidaten(eigeneWorkerId: string, cutoff: Date, pool: string): Promise<VerwaistKandidat[]>
  /** Zurueck auf `queued`, `restartRequeues` +1, Worker, Zeitpunkt und Start-Sperre weg. */
  neuEinreihen(s: VerwaistSchluessel, jetzt: Date): Promise<boolean>
  aufgeben(s: VerwaistSchluessel, jetzt: Date, error: JobFehler & { details: Record<string, unknown> }): Promise<boolean>
  processIdLoeschen(jobId: string, jetzt: Date): Promise<void>
  /** Auftraege aller Personen und Pools zu diesen Quellen der Library. */
  zuQuellen(libraryId: string, sourceIds: string[]): Promise<AuftragZurQuelle[]>
  /** Quellen der Library, zu denen beendete Auftraege noch Inhalte halten (`INHALT_FELDER`); je Quelle der juengste Stand. */
  quellenMitInhalt(libraryId: string): Promise<QuelleMitInhalt[]>
  /** Nimmt die Inhalte aus einem Auftrag, der weder wartet noch laeuft; `updatedAt` bleibt. */
  inhaltEntfernen(jobId: string): Promise<InhaltErgebnis>
}

export type ExternalJobsSpeicher = JobSchreibSpeicher & JobTraceSpeicher & JobLeseSpeicher & JobWorkerSpeicher
