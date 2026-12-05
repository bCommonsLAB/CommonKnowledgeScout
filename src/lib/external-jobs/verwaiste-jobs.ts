/**
 * @fileoverview Verwaiste Jobs nach einem Neustart sofort neu einreihen.
 *
 * @description
 * Ein Job `running`, dessen `workerId` keinen frischen Herzschlag mehr hat
 * (`worker-herzschlag.ts`), ist verwaist: Sein Prozess ist tot (Redeploy, Absturz).
 * Statt 30 Minuten auf den Reaper zu warten, geht er zurueck auf `queued` —
 * hoechstens `JOBS_WORKER_RESTART_MAX_REQUEUES`-mal (Vorgabe 2), danach `failed`
 * mit `worker_restart_giveup`. Jobs ohne `workerId` (vor dem Deploy geclaimed)
 * fasst diese Pruefung nicht an; fuer sie bleibt der 30-Minuten-Reaper.
 *
 * Neu eingereiht werden NUR Jobtypen, deren Arbeit ganz im Prozess laeuft und deren
 * Wiederholung sicher ist (siehe `NEU_EINREIHBAR`). Alle anderen bleiben wie bisher
 * beim Reaper, aus diesen Gruenden:
 * - Datei-Jobs ueber den Secretary (pdf, audio, video, office, image, text …): Nach
 *   dem Absenden arbeitet der Secretary AUSSERHALB des Prozesses weiter und ruft die
 *   Callback-Route spaeter auf — der Job ist nicht verwaist. Neu einreihen hiesse
 *   Doppellauf (doppelte Kosten, Artefakt doppelt).
 * - overlap-report: legt den Bericht per Insert an — Wiederholung ergaebe zwei Berichte.
 * - golden-set: schreibt je Lauf eine neue Berichtsdatei, teuer (Modellaufruf je Frage).
 * - web-source: legt Dateien, Ordner und Transkriptions-Jobs an — nicht idempotent.
 *
 * Doppellauf-Schutz: Das Zurueckstellen ist atomar und prueft `status: running` UND die
 * tote `workerId`; ein inzwischen neu geclaimter Job wird so nie getroffen. Die
 * Start-Sperre wird geloescht, damit die Start-Route den Job wieder annimmt.
 *
 * @module external-jobs
 */

import { getCollection } from '@/lib/mongodb-service'
import { currentWorkerPoolMongoMatch } from '@/lib/env'
import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import type { ExternalJob } from '@/types/external-job'
import { lebendeWorkerIds } from './worker-herzschlag'

export const VORGABE_MAX_NEU_EINREIHUNGEN = 2

/** `job_type:operation` → warum eine Wiederholung sicher ist. */
export const NEU_EINREIHBAR: ReadonlyMap<string, string> = new Map([
  ['translation:translate', 'schreibt genau eine Locale per Ueberschreiben; Gate translationStatus=done ueberspringt Erledigtes'],
  ['doc-relations:recompute', 'ersetzt die Kanten (replaceEdges*) — Wiederholung ueberschreibt'],
  ['doc-similarity:recompute', 'deterministisch, ueberschreibt similarity_neighbors'],
  ['doc-teppich:recompute', 'deterministisch, ueberschreibt die teppich_*-Felder'],
])

export function istNeuEinreihbar(jobType: string, operation: string | undefined): boolean {
  return NEU_EINREIHBAR.has(`${jobType}:${operation ?? ''}`)
}

/** Obergrenze aus `JOBS_WORKER_RESTART_MAX_REQUEUES` (ganze Zahl >= 0; 0 = sofort failed). */
export function maxNeuEinreihungen(): number {
  const raw = process.env.JOBS_WORKER_RESTART_MAX_REQUEUES
  if (raw === undefined || raw.trim() === '') return VORGABE_MAX_NEU_EINREIHUNGEN
  const wert = Number(raw)
  if (!Number.isInteger(wert) || wert < 0) {
    throw new Error(`JOBS_WORKER_RESTART_MAX_REQUEUES: ungueltiger Wert "${raw}" — erwartet ganze Zahl >= 0`)
  }
  return wert
}

export interface VerwaistErgebnis {
  neuEingereiht: string[]
  aufgegeben: string[]
  /** Verwaist, aber nicht sicher wiederholbar — bleibt beim 30-Minuten-Reaper. */
  demReaperUeberlassen: string[]
}

interface VerwaistKandidat {
  jobId: string
  workerId: string
  job_type: string
  operation?: string
  restartRequeues?: number
}

export async function raeumeVerwaisteJobs(args: {
  eigeneWorkerId: string
  totNachMs: number
  maxNeuEinreihungen: number
  jetzt?: Date
}): Promise<VerwaistErgebnis> {
  const jetzt = args.jetzt ?? new Date()
  const ergebnis: VerwaistErgebnis = { neuEingereiht: [], aufgegeben: [], demReaperUeberlassen: [] }
  const col = await getCollection<ExternalJob>('external_jobs')
  // `claimedAt` aelter als die Tot-Schwelle: ein frisch geclaimter Job eines gerade
  // gestarteten Prozesses (erster Herzschlag noch unterwegs) wird nie verdaechtigt.
  const cutoff = new Date(jetzt.getTime() - args.totNachMs)
  const kandidaten = (await col
    .find(
      { status: 'running', workerId: { $exists: true, $ne: args.eigeneWorkerId }, claimedAt: { $lt: cutoff }, ...currentWorkerPoolMongoMatch() },
      { projection: { jobId: 1, workerId: 1, job_type: 1, operation: 1, restartRequeues: 1, _id: 0 } },
    )
    .limit(50)
    .toArray()) as unknown as VerwaistKandidat[]
  if (kandidaten.length === 0) return ergebnis

  const lebend = await lebendeWorkerIds([...new Set(kandidaten.map((k) => k.workerId))], args.totNachMs, jetzt)
  const repo = new ExternalJobsRepository()
  for (const job of kandidaten) {
    if (lebend.has(job.workerId)) continue
    if (!istNeuEinreihbar(job.job_type, job.operation)) {
      ergebnis.demReaperUeberlassen.push(job.jobId)
      continue
    }
    const bisher = job.restartRequeues ?? 0
    const filter = { jobId: job.jobId, status: 'running' as const, workerId: job.workerId }
    if (bisher < args.maxNeuEinreihungen) {
      const res = await col.updateOne(filter, {
        $set: { status: 'queued', updatedAt: jetzt },
        $inc: { restartRequeues: 1 },
        $unset: { workerId: '', claimedAt: '', startLock: '' },
      })
      if (res.modifiedCount !== 1) continue
      ergebnis.neuEingereiht.push(job.jobId)
      await repo.traceAddEvent(job.jobId, {
        spanId: 'job', name: 'requeued_after_restart', level: 'warn',
        message: `Prozess ${job.workerId} lebt nicht mehr — Job neu eingereiht (${bisher + 1}/${args.maxNeuEinreihungen})`,
        attributes: { alteWorkerId: job.workerId, versuch: bisher + 1, max: args.maxNeuEinreihungen },
      })
      continue
    }
    const meldung =
      `Prozess ${job.workerId} lebt nicht mehr; der Job wurde schon ${bisher}-mal nach einem Neustart ` +
      `neu eingereiht (Grenze ${args.maxNeuEinreihungen}) — aufgegeben. Bei Bedarf neu starten.`
    const res = await col.updateOne(filter, {
      $set: {
        status: 'failed', updatedAt: jetzt,
        error: { code: 'worker_restart_giveup', message: meldung, details: { alteWorkerId: job.workerId, neuEinreihungen: bisher } },
      },
    })
    if (res.modifiedCount !== 1) continue
    ergebnis.aufgegeben.push(job.jobId)
    await repo.traceAddEvent(job.jobId, {
      spanId: 'job', name: 'worker_restart_giveup', level: 'error', message: meldung,
      attributes: { alteWorkerId: job.workerId, neuEinreihungen: bisher },
    })
  }
  return ergebnis
}
