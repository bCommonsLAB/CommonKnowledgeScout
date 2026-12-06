/**
 * @fileoverview Tabellen `external_jobs` und `worker_heartbeats` (Welle P4).
 *
 * In MongoDB ist ein Auftrag ein Dokument mit verschachtelten Teilen
 * (Parameter, Schritte, Protokoll, Trace). Hier wird Spalte, wonach gefiltert,
 * sortiert oder gesperrt wird; der Rest bleibt als JSON in `daten`:
 *
 * - Eigene Spalten (nicht in `daten`): Kennung, Art, Status, Pool, haltender
 *   Prozess (`worker_id`, `claimed_at`), Start-Sperre, Besitzer, Library,
 *   Zeitstempel. Der Worker holt und sperrt ueber sie in EINEM Ausdruck.
 * - Abgeleitete Spalten (aus `daten` berechnet, nur lesbar): Quelle,
 *   Ergebnis und Batch aus `correlation`/`result`, fuer die Suchen der
 *   Oberflaeche. So kann `daten` nicht von ihnen abweichen.
 * - `daten`: alles andere, Datumswerte als `{ "$date": "<ISO>" }`, damit sie
 *   als Datum zurueckkommen (`external-jobs-sql-zeile.ts`).
 *
 * Pool- und Worker-Kennung sind eigene Spalten: Spaeter holen mehrere Rechner
 * aus einer Liste, je Rechner ein Pool (Zielbild Betriebsarten §11).
 */
import { sql } from 'drizzle-orm'
import { index, integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

const zeit = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' })

export const externalJobs = pgTable(
  'external_jobs',
  {
    jobId: text('job_id').primaryKey(),
    jobType: text('job_type').notNull(),
    status: text('status').notNull(),
    /** Pool des Prozesses, der den Auftrag anlegte (`JOBS_WORKER_POOL_ID`). */
    workerPoolId: text('worker_pool_id').notNull(),
    /** Prozess, der den Auftrag haelt (`prozessKennung`); null, solange er wartet. */
    workerId: text('worker_id'),
    claimedAt: zeit('claimed_at'),
    /** Start-Sperre der `/start`-Route (`StartLock`); null = frei. */
    startLock: jsonb('start_lock'),
    userEmail: text('user_email').notNull(),
    /** Gruppe der gerechten Platzvergabe; null bei Altbestand ohne Library. */
    libraryId: text('library_id'),
    createdAt: zeit('created_at').notNull(),
    updatedAt: zeit('updated_at').notNull(),
    /** Uebrige Felder des Auftrags (`ExternalJob` ohne die Spalten oben). */
    daten: jsonb('daten').notNull(),
    sourceItemId: text('source_item_id').generatedAlwaysAs(sql`("daten" #>> '{correlation,source,itemId}')`),
    sourceName: text('source_name').generatedAlwaysAs(sql`("daten" #>> '{correlation,source,name}')`),
    resultItemId: text('result_item_id').generatedAlwaysAs(sql`("daten" #>> '{result,savedItemId}')`),
    batchId: text('batch_id').generatedAlwaysAs(sql`("daten" #>> '{correlation,batchId}')`),
    batchName: text('batch_name').generatedAlwaysAs(sql`("daten" #>> '{correlation,batchName}')`),
  },
  (t) => [
    index('external_jobs_status_pool_updated').on(t.status, t.workerPoolId, t.updatedAt),
    index('external_jobs_status_worker').on(t.status, t.workerId),
    index('external_jobs_user_updated').on(t.userEmail, t.updatedAt),
    index('external_jobs_user_library_source_item').on(t.userEmail, t.libraryId, t.sourceItemId),
    index('external_jobs_user_library_source_name').on(t.userEmail, t.libraryId, t.sourceName),
    index('external_jobs_user_result_item').on(t.userEmail, t.resultItemId),
  ],
)

/** Herzschlag je Prozess; verwaiste Auftraege werden daran erkannt. */
export const workerHeartbeats = pgTable(
  'worker_heartbeats',
  {
    workerId: text('worker_id').primaryKey(),
    pool: text('pool').notNull(),
    pid: integer('pid').notNull(),
    host: text('host').notNull(),
    startedAt: zeit('started_at').notNull(),
    lastSeen: zeit('last_seen').notNull(),
  },
  (t) => [index('worker_heartbeats_last_seen').on(t.lastSeen)],
)
