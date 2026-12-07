/**
 * @fileoverview Domaene `external_jobs` in PostgreSQL/PGlite (Welle P4), Lesen.
 *
 * Gefiltert wird ueber Spalten (auch die aus `daten` abgeleiteten fuer Quelle,
 * Ergebnis und Batch). Wo MongoDB bei gleichem `updatedAt` die natuerliche
 * Reihenfolge nimmt, entscheidet hier zusaetzlich die Auftrags-ID.
 */

import 'server-only'
import { and, asc, count, desc, eq, inArray, or, sql, type SQL } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { externalJobs as j } from '@/lib/db/schema'
import type { JobLeseSpeicher, JobListenFilter, JobZaehlFilter, NeuesterJobSuche } from './external-jobs-speicher'
import { jobAus } from './external-jobs-sql-zeile'

/** Teiltext ohne Ruecksicht auf Gross-/Kleinschreibung (wie der maskierte Regex `/…/i` in MongoDB). */
function enthaelt(spalte: SQL | typeof j.jobId, text: string): SQL {
  return sql`strpos(lower(coalesce(${spalte}, '')), lower(${text})) > 0`
}

function zaehlBedingungen(userEmail: string, filter: JobZaehlFilter, pool: string): SQL[] {
  const bed: SQL[] = [eq(j.userEmail, userEmail), eq(j.workerPoolId, pool)]
  if (filter.libraryId) bed.push(eq(j.libraryId, filter.libraryId))
  if (filter.batchId) bed.push(eq(j.batchId, filter.batchId))
  if (filter.batchName) bed.push(eq(j.batchName, filter.batchName))
  return bed
}

function listenBedingungen(userEmail: string, filter: JobListenFilter, pool: string): SQL[] {
  const bed = zaehlBedingungen(userEmail, filter, pool)
  // Wie `$in: []` in MongoDB: eine leere Statusliste trifft nichts.
  if (filter.status) bed.push(filter.status.length > 0 ? inArray(j.status, filter.status) : sql`false`)
  if (filter.q) {
    const q = filter.q
    bed.push(or(enthaelt(sql`${j.sourceName}`, q), enthaelt(sql`${j.sourceItemId}`, q), enthaelt(j.jobId, q)) as SQL)
  }
  return bed
}

function neuesterBedingung(userEmail: string, suche: NeuesterJobSuche, pool: string): SQL | undefined {
  const basis = [eq(j.userEmail, userEmail), eq(j.workerPoolId, pool)]
  switch (suche.nach) {
    case 'quelle-id':
      return and(...basis, eq(j.libraryId, suche.libraryId), eq(j.sourceItemId, suche.itemId))
    case 'quelle-name':
      return and(...basis, eq(j.libraryId, suche.libraryId), eq(j.sourceName, suche.name))
    case 'ergebnis-id':
      return and(...basis, eq(j.resultItemId, suche.itemId))
    case 'datei-id':
      return and(...basis, eq(j.libraryId, suche.libraryId), or(eq(j.sourceItemId, suche.fileId), eq(j.resultItemId, suche.fileId)))
    default: {
      const unbekannt: never = suche
      throw new Error(`Unbekannte Auftragssuche: ${JSON.stringify(unbekannt)}`)
    }
  }
}

export function sqlJobsLesen(db: Datenbank): JobLeseSpeicher {
  return {
    async holen(jobId) {
      const [zeile] = await db.select().from(j).where(eq(j.jobId, jobId))
      return zeile ? jobAus(zeile) : null
    },
    async aktiveFinden(libraryId, jobType, pool) {
      const zeilen = await db.select().from(j)
        .where(and(eq(j.libraryId, libraryId), eq(j.jobType, jobType), inArray(j.status, ['queued', 'running']), eq(j.workerPoolId, pool)))
        .orderBy(asc(j.createdAt), asc(j.jobId))
      return zeilen.map(jobAus)
    },
    async liste(userEmail, filter, seite, pool) {
      const wo = and(...listenBedingungen(userEmail, filter, pool))
      const [zeilen, [{ anzahl }]] = await Promise.all([
        db.select().from(j).where(wo).orderBy(desc(j.updatedAt), asc(j.jobId)).offset(seite.skip).limit(seite.limit),
        db.select({ anzahl: count() }).from(j).where(wo),
      ])
      return { items: zeilen.map(jobAus), total: anzahl }
    },
    async neuester(userEmail, suche, pool) {
      const [zeile] = await db.select().from(j).where(neuesterBedingung(userEmail, suche, pool))
        .orderBy(desc(j.updatedAt), asc(j.jobId)).limit(1)
      return zeile ? jobAus(zeile) : null
    },
    async batchNamen(userEmail, libraryId, pool) {
      const bed = zaehlBedingungen(userEmail, { libraryId }, pool)
      // Wie `$type: 'string', $ne: ''` in MongoDB
      bed.push(sql`jsonb_typeof(${j.daten} #> '{correlation,batchName}') = 'string'`, sql`${j.batchName} <> ''`)
      // Sortiert nach Bytes wie MongoDB, nicht nach der Sortierregel der Datenbank
      const zeilen = await db.select({ name: j.batchName }).from(j).where(and(...bed))
        .groupBy(j.batchName).orderBy(sql`${j.batchName} COLLATE "C"`)
      return zeilen.map((z) => z.name).filter((n): n is string => typeof n === 'string' && n.length > 0)
    },
    async zaehleNachStatus(userEmail, filter, pool) {
      const zeilen = await db.select({ status: j.status, anzahl: count() }).from(j)
        .where(and(...zaehlBedingungen(userEmail, filter, pool))).groupBy(j.status)
      return Object.fromEntries(zeilen.map((z) => [z.status, z.anzahl]))
    },
    async aeltesteWartende(userEmail, filter, pool) {
      const [zeile] = await db.select({ updatedAt: j.updatedAt }).from(j)
        .where(and(...zaehlBedingungen(userEmail, filter, pool), eq(j.status, 'queued')))
        .orderBy(asc(j.updatedAt)).limit(1)
      return zeile ? zeile.updatedAt : null
    },
  }
}
