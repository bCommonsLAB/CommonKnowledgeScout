/**
 * Gemeinsames der Contract-Tests `external_jobs` / `worker_heartbeats` (Welle P4).
 *
 * Jede Testdatei braucht die beiden Mocks (vitest hebt nur Mocks der Testdatei an):
 *
 *   vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe-p4')).mongoServiceAttrappeP4())
 *   vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))
 *
 * Zeit: nur `Date` wird vorgetaeuscht (`toFake: ['Date']`), damit PGlite mit
 * echten Timern laeuft.
 */
import { vi } from 'vitest'
import type { ExternalJob } from '@/types/external-job'
import { p4Attrappe } from '../db/mongo-attrappe-p4'
import { vertragsTreiber, type VertragsTreiber } from './vertrag-treiber'

export const TABELLEN = ['external_jobs', 'worker_heartbeats']
export const NUTZER = 'person@example.org'

/** Treiber wie in `vertrag-treiber.ts`; leert zusaetzlich die P4-Attrappe. */
export function p4Treiber(): VertragsTreiber[] {
  return vertragsTreiber(TABELLEN).map((t) => ({
    ...t,
    leeren: async () => { await t.leeren(); p4Attrappe.leeren() },
  }))
}

/** Uhr auf einen festen Zeitpunkt (Minuten nach 06.12.2026 10:00 UTC). */
export function uhr(minute: number): Date {
  const zeit = new Date(Date.UTC(2026, 11, 6, 10, minute))
  vi.setSystemTime(zeit)
  return zeit
}

export function zeitlupe(): void {
  vi.useFakeTimers({ toFake: ['Date'] })
}

/** Ein Auftrag, wie die Pipeline ihn anlegt (ohne createdAt/updatedAt). */
export function auftrag(jobId: string, mehr: Partial<ExternalJob> = {}): Omit<ExternalJob, 'createdAt' | 'updatedAt'> {
  const libraryId = mehr.libraryId ?? 'lib-a'
  return {
    jobId,
    jobSecretHash: 'hash',
    job_type: 'pdf',
    operation: 'extract',
    worker: 'secretary',
    status: 'queued',
    libraryId,
    userEmail: NUTZER,
    correlation: { jobId, libraryId, source: { itemId: `datei-${jobId}`, name: `Bericht ${jobId}.pdf`, mediaType: 'pdf' } },
    parameters: { sprache: 'de' },
    steps: [
      { name: 'extract_pdf', status: 'pending' },
      { name: 'transform_template', status: 'pending' },
    ],
    ...mehr,
  }
}

/** Auftrag ohne die MongoDB-Kennung `_id` (SQL hat keine). */
export function ohneId<T>(job: T): T {
  if (!job || typeof job !== 'object') return job
  const { _id, ...rest } = job as T & { _id?: unknown }
  void _id
  return rest as T
}

export interface TraceTeil {
  spans?: Array<{ spanId: string; status: string; endedAt?: Date; attributes?: Record<string, unknown> }>
  events?: Array<{ name: string; spanId: string | null }>
  currentSpanId?: string
}

/** Trace eines gelesenen Auftrags (Feld ausserhalb des Typs). */
export function traceVon(job: ExternalJob | null): TraceTeil {
  return ((job as unknown as { trace?: TraceTeil } | null)?.trace) ?? {}
}
