/**
 * @fileoverview Haengende Auftraege aufraeumen (`reapStaleRunning`, Welle P4 aus dem Repo geloest).
 *
 * Setzt `running`-Auftraege des Pools, deren `updatedAt` aelter ist als
 * `maxAgeMs`, auf `failed` und schreibt je Auftrag ein Trace-Ereignis
 * `stale_running_reaped`. Der Watchdog je Auftrag lebt im Speicher und
 * stirbt mit dem Prozess; das hier ist die Notbremse ueber die Datenhaltung.
 * Inhalt unveraendert aus `src/lib/external-jobs-repository.ts` vor der Welle.
 */

import 'server-only'
import { ereignisSchreiben, jobSpanSchliessen } from './external-jobs-ablaeufe'
import type { ExternalJobsSpeicher, StillstandKandidat } from './external-jobs-speicher'

/** Eine vom Reaper aufgeraeumte Karteileiche — genug, um sie zu benennen. */
export interface ReapedJob {
  jobId: string
  jobType: string | null
  fileName: string | null
  /** Letztes Lebenszeichen (ISO) oder null, wenn der Zeitstempel unlesbar war. */
  lastUpdatedAt: string | null
  /** Wie lange der Job stillstand, in ms — null bei unlesbarem Zeitstempel. */
  stillstandMs: number | null
}

export interface ReapResult {
  reaped: number
  ids: string[]
  details: ReapedJob[]
}

export interface AufraeumOptionen {
  workerId?: string
  filter?: { userEmail?: string; libraryId?: string }
  /** true = von Hand ueber die MCP-Bruecke ausgeloest, nicht vom Tick-Reaper. */
  handAusgeloest?: boolean
}

/**
 * `updatedAt` liegt je nach Schreibweg als Date, ISO-String oder Zahl vor.
 * Unlesbare Werte werden NICHT geraten, sondern als `null` gemeldet.
 */
function toMillis(raw: StillstandKandidat['updatedAt']): number | null {
  if (raw instanceof Date) return raw.getTime()
  if (typeof raw === 'string' || typeof raw === 'number') {
    const ms = new Date(raw).getTime()
    return Number.isFinite(ms) ? ms : null
  }
  return null
}

/** Wie in der Fassade vor der Welle: ohne Pruefung auf endliche Zahl. */
function rohMillis(raw: StillstandKandidat['updatedAt']): number | null {
  if (raw instanceof Date) return raw.getTime()
  if (typeof raw === 'string' || typeof raw === 'number') return new Date(raw).getTime()
  return null
}

function meldungFuer(maxAgeMs: number, handAusgeloest: boolean | undefined): string {
  // Der automatische Reaper darf den Prozess-Restart als wahrscheinlichste Ursache
  // nennen; ein Hand-Reap kann mit viel kuerzerer Schwelle laufen, dort waere sie geraten.
  const sekunden = Math.floor(maxAgeMs / 1000)
  return handAusgeloest
    ? `Job > ${sekunden}s in „running“ ohne Lebenszeichen — ueber die Bruecke (jobs_aufraeumen) ` +
        'auf „failed" gesetzt, um den Worker-Slot freizugeben. Der Job ist gescheitert, nicht ' +
        'erledigt: bei Bedarf neu starten.'
    : `Job > ${sekunden}s in „running“ ohne Lebenszeichen — Reaper hat ihn auf „failed“ gesetzt ` +
        '(Watchdog war wahrscheinlich durch Prozess-Restart verloren).'
}

/**
 * `options.filter` grenzt auf User und/oder Library ein — der Hand-Reap ueber die
 * MCP-Bruecke (`jobs_aufraeumen`) raeumt damit nur eigene Auftraege. Der Worker
 * ruft ohne Filter auf und bleibt fuer den ganzen Pool zustaendig.
 */
export async function stillstehendeAufgeben(
  s: ExternalJobsSpeicher,
  pool: string,
  maxAgeMs: number,
  options: AufraeumOptionen,
): Promise<ReapResult> {
  const now = new Date()
  const cutoff = new Date(now.getTime() - maxAgeMs)
  const stale = await s.stillstehendeFinden(cutoff, pool, options.filter ?? {}, 50)
  if (stale.length === 0) return { reaped: 0, ids: [], details: [] }

  const meldung = meldungFuer(maxAgeMs, options.handAusgeloest)
  const reapedIds: string[] = []
  const details: ReapedJob[] = []
  for (const kandidat of stale) {
    const { jobId } = kandidat
    const lastUpdatedAtMs = rohMillis(kandidat.updatedAt)
    const error = {
      code: 'stale_running_reaped',
      message: meldung,
      details: {
        handAusgeloest: options.handAusgeloest === true,
        reapedAtMs: now.getTime(),
        lastUpdatedAtMs,
        maxAgeMs,
        reaperWorkerId: options.workerId ?? null,
      },
    }
    if (!(await s.statusSetzen(jobId, 'failed', { error }, now, 'running'))) continue

    reapedIds.push(jobId)
    const lastUpdatedMs = toMillis(kandidat.updatedAt)
    details.push({
      jobId,
      jobType: kandidat.jobType,
      fileName: kandidat.fileName,
      lastUpdatedAt: lastUpdatedMs === null ? null : new Date(lastUpdatedMs).toISOString(),
      stillstandMs: lastUpdatedMs === null ? null : now.getTime() - lastUpdatedMs,
    })

    // Job-Root-Span sauber beenden, wie in setStatus(failed)
    await jobSpanSchliessen(s, jobId, 'failed', now)
    // Forensisches Trace-Event je Job — nicht abbrechen, falls trace-Pfad fehlt.
    try {
      await ereignisSchreiben(s, jobId, {
        spanId: 'job',
        name: 'stale_running_reaped',
        level: 'error',
        message: `Reaper: Job lief > ${Math.floor(maxAgeMs / 1000)}s ohne Update`,
        attributes: { maxAgeMs, reapedAtMs: now.getTime(), lastUpdatedAtMs, reaperWorkerId: options.workerId ?? null },
      })
    } catch {
      // Trace-Event ist Best-Effort — bei beschaedigtem trace-Feld nicht blockieren.
    }
  }
  return { reaped: reapedIds.length, ids: reapedIds, details }
}
