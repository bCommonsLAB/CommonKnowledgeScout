/**
 * @fileoverview Auftrag ↔ Tabellenzeile `external_jobs` (Welle P4) und Aendern unter Zeilensperre.
 *
 * - Spalten (Status, Pool, Worker, Sperre, Besitzer, Library, Zeitstempel)
 *   stehen nicht in `daten`; leere Spalten fehlen im gelesenen Auftrag, wie
 *   ein fehlendes Feld in MongoDB.
 * - `daten` traegt den Rest. Datumswerte werden als `{ "$date": "<ISO>" }`
 *   geschrieben und als `Date` gelesen (exakt, ohne Raten an Texten);
 *   `undefined` wird `null`, wie der MongoDB-Treiber es schreibt.
 * - `aendern()` liest die Zeile mit `FOR UPDATE`, aendert den Auftrag in
 *   JavaScript und schreibt ihn in derselben Transaktion zurueck. Auf
 *   PostgreSQL haelt die Zeilensperre gleichzeitige Schreiber an; PGlite hat
 *   eine Verbindung und reiht jede Abfrage hinter die laufende Transaktion.
 */

import 'server-only'
import { eq } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { externalJobs } from '@/lib/db/schema'
import type { ExternalJob } from '@/types/external-job'

/** Ein Auftrag als veraenderbares Objekt (auch Felder ausserhalb des Typs, z. B. `trace`). */
export type JobDoc = Record<string, unknown>
type Zeile = typeof externalJobs.$inferSelect
type NeueZeile = typeof externalJobs.$inferInsert

const DATUM = '$date'

/** Fuer `daten`: Date → `{ $date }`, undefined → null. */
export function kodiere(wert: unknown): unknown {
  if (wert instanceof Date) return { [DATUM]: wert.toISOString() }
  if (Array.isArray(wert)) return wert.map((v) => (v === undefined ? null : kodiere(v)))
  if (wert !== null && typeof wert === 'object') {
    return Object.fromEntries(Object.entries(wert).map(([k, v]) => [k, v === undefined ? null : kodiere(v)]))
  }
  return wert
}

export function dekodiere(wert: unknown): unknown {
  if (Array.isArray(wert)) return wert.map(dekodiere)
  if (wert !== null && typeof wert === 'object') {
    const eintraege = Object.entries(wert)
    if (eintraege.length === 1 && eintraege[0][0] === DATUM && typeof eintraege[0][1] === 'string') return new Date(eintraege[0][1])
    return Object.fromEntries(eintraege.map(([k, v]) => [k, dekodiere(v)]))
  }
  return wert
}

function alsDatum(wert: unknown, feld: string): Date {
  if (wert instanceof Date) return wert
  throw new Error(`external_jobs: ${feld} muss ein Datum sein, ist ${typeof wert}`)
}

function textOderNull(wert: unknown, feld: string): string | null {
  if (wert === undefined || wert === null) return null
  if (typeof wert === 'string') return wert
  throw new Error(`external_jobs: ${feld} muss Text sein, ist ${typeof wert}`)
}

/** Zeile fuer Einfuegen und Zurueckschreiben. */
export function zeileAus(job: JobDoc): NeueZeile {
  const { jobId, job_type, status, workerPoolId, workerId, claimedAt, startLock, userEmail, libraryId, createdAt, updatedAt, ...rest } = job
  const pool = textOderNull(workerPoolId, 'workerPoolId')
  if (!pool) throw new Error(`external_jobs: Auftrag ${String(jobId)} ohne workerPoolId`)
  return {
    jobId: String(jobId),
    jobType: String(job_type),
    status: String(status),
    workerPoolId: pool,
    workerId: textOderNull(workerId, 'workerId'),
    claimedAt: claimedAt === undefined || claimedAt === null ? null : alsDatum(claimedAt, 'claimedAt'),
    startLock: startLock === undefined || startLock === null ? null : kodiere(startLock),
    userEmail: String(userEmail),
    libraryId: textOderNull(libraryId, 'libraryId'),
    createdAt: alsDatum(createdAt, 'createdAt'),
    updatedAt: alsDatum(updatedAt, 'updatedAt'),
    daten: kodiere(rest),
  }
}

export function jobAus(z: Zeile): ExternalJob {
  const job = dekodiere(z.daten) as JobDoc
  Object.assign(job, {
    jobId: z.jobId, job_type: z.jobType, status: z.status, workerPoolId: z.workerPoolId,
    userEmail: z.userEmail, createdAt: z.createdAt, updatedAt: z.updatedAt,
  })
  if (z.workerId !== null) job.workerId = z.workerId
  if (z.claimedAt !== null) job.claimedAt = z.claimedAt
  if (z.startLock !== null) job.startLock = dekodiere(z.startLock)
  if (z.libraryId !== null) job.libraryId = z.libraryId
  return job as unknown as ExternalJob
}

/**
 * Aendert einen Auftrag unter Zeilensperre. `aenderung` aendert das Objekt und
 * gibt false zurueck, wenn die Bedingung nicht passt (dann wird nichts geschrieben).
 * true, wenn geschrieben wurde; false auch, wenn es den Auftrag nicht gibt.
 */
export async function aendern(db: Datenbank, jobId: string, aenderung: (job: JobDoc) => boolean): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [zeile] = await tx.select().from(externalJobs).where(eq(externalJobs.jobId, jobId)).for('update')
    if (!zeile) return false
    const job = jobAus(zeile) as unknown as JobDoc
    if (!aenderung(job)) return false
    await tx.update(externalJobs).set(zeileAus(job)).where(eq(externalJobs.jobId, jobId))
    return true
  })
}

/** Unterobjekt unter `feld`; legt es an, wenn es fehlt. Wirft, wenn dort etwas anderes steht (wie MongoDB). */
export function objektAn(doc: JobDoc, feld: string): JobDoc {
  const wert = doc[feld]
  if (wert === undefined || wert === null) {
    const neu: JobDoc = {}
    doc[feld] = neu
    return neu
  }
  if (typeof wert !== 'object' || Array.isArray(wert)) throw new Error(`external_jobs: ${feld} ist kein Objekt`)
  return wert as JobDoc
}

/** Liste unter `feld` (fehlend = leer, angelegt). Wirft, wenn dort keine Liste steht (wie `$push`). */
export function listeAn(doc: JobDoc, feld: string): JobDoc[] {
  const wert = doc[feld]
  if (wert === undefined || wert === null) {
    const neu: JobDoc[] = []
    doc[feld] = neu
    return neu
  }
  if (!Array.isArray(wert)) throw new Error(`external_jobs: ${feld} ist keine Liste`)
  return wert as JobDoc[]
}
