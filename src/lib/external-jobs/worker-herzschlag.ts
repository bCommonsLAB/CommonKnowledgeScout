/**
 * @fileoverview Herzschlag der Job-Prozesse — erkennt, ob der Prozess, der einen Job haelt, noch lebt.
 *
 * @description
 * Befund 04.12.2026: Nach einem Redeploy blieben sechs Jobs `running`, obwohl ihr
 * Prozess tot war; der 30-Minuten-Reaper erkannte sie erst spaet, alle Plaetze waren
 * so lange belegt. Ein Job wusste nicht, welcher Prozess ihn haelt.
 *
 * Jetzt hat jeder Node-Prozess eine Kennung (`prozessKennung`, eine UUID je Prozess,
 * auf `globalThis` gepinnt, damit HMR keine zweite erzeugt). Der Worker setzt sie beim
 * Claim als `workerId` an den Job, die Start-Route beim Annehmen (dort laeuft die Arbeit,
 * das kann eine andere Instanz sein). Jeder Prozess, der Jobs haelt, schreibt alle
 * `JOBS_WORKER_HEARTBEAT_INTERVAL_MS` einen Herzschlag nach `worker_heartbeats`.
 *
 * „Tot" heisst: kein Herzschlag juenger als `JOBS_WORKER_HEARTBEAT_DEAD_AFTER_MS`.
 * Der Pool wird beim Pruefen bewusst NICHT gefiltert — ein lebender Prozess einer
 * anderen Instanz oder eines anderen Pools schreibt seinen Herzschlag und gilt damit
 * immer als lebendig. Fehlt der Herzschlag ganz, gilt der Prozess als tot.
 *
 * @module external-jobs
 */

import { randomUUID } from 'crypto'
import { hostname } from 'os'
import { getCollection } from '@/lib/mongodb-service'
import { getJobsWorkerPoolId } from '@/lib/env'
import { FileLogger } from '@/lib/debug/logger'

export const HERZSCHLAG_COLLECTION = 'worker_heartbeats'
export const VORGABE_HERZSCHLAG_INTERVALL_MS = 10_000
export const VORGABE_TOT_NACH_MS = 60_000
/** Alte Herzschlaege raeumt Mongo selbst weg (TTL); ein fehlender gilt ohnehin als tot. */
const HERZSCHLAG_TTL_SEKUNDEN = 7 * 24 * 3600

export interface WorkerHerzschlag {
  workerId: string
  pool: string
  pid: number
  host: string
  startedAt: Date
  lastSeen: Date
}

/** Liest eine Dauer in ms aus der Umgebung. Ungueltige Werte werfen statt still zu weichen. */
export function leseMsAusEnv(name: string, vorgabe: number): number {
  const raw = process.env[name]
  if (raw === undefined || raw.trim() === '') return vorgabe
  const wert = Number(raw)
  if (!Number.isFinite(wert) || wert <= 0) {
    throw new Error(`${name}: ungueltiger Wert "${raw}" — erwartet eine positive Zahl in ms`)
  }
  return wert
}

export interface HerzschlagSchwellen {
  intervallMs: number
  totNachMs: number
}

/**
 * Schwellen aus der Umgebung. Die Tot-Schwelle muss mindestens zwei Intervalle
 * betragen, sonst haelt ein einziger verspaeteter Herzschlag einen lebenden Prozess
 * fuer tot — und sein Job liefe doppelt.
 */
export function herzschlagSchwellen(): HerzschlagSchwellen {
  const intervallMs = leseMsAusEnv('JOBS_WORKER_HEARTBEAT_INTERVAL_MS', VORGABE_HERZSCHLAG_INTERVALL_MS)
  const totNachMs = leseMsAusEnv('JOBS_WORKER_HEARTBEAT_DEAD_AFTER_MS', VORGABE_TOT_NACH_MS)
  if (totNachMs < 2 * intervallMs) {
    throw new Error(
      `JOBS_WORKER_HEARTBEAT_DEAD_AFTER_MS (${totNachMs}) muss mindestens doppelt so gross sein wie ` +
        `JOBS_WORKER_HEARTBEAT_INTERVAL_MS (${intervallMs})`,
    )
  }
  return { intervallMs, totNachMs }
}

interface HerzschlagGlobal {
  __ksJobsProzessKennung__?: string
  __ksJobsHerzschlagTimer__?: NodeJS.Timeout
}
const g = globalThis as unknown as HerzschlagGlobal

/** Kennung dieses Node-Prozesses (eine je Prozess, HMR-fest). */
export function prozessKennung(): string {
  if (!g.__ksJobsProzessKennung__) g.__ksJobsProzessKennung__ = randomUUID()
  return g.__ksJobsProzessKennung__
}

let indexBereit: Promise<unknown> | null = null

export async function herzschlagCollection() {
  const col = await getCollection<WorkerHerzschlag>(HERZSCHLAG_COLLECTION)
  if (!indexBereit) {
    indexBereit = Promise.all([
      col.createIndex({ workerId: 1 }, { unique: true, name: 'workerId_unique' }),
      col.createIndex({ lastSeen: 1 }, { expireAfterSeconds: HERZSCHLAG_TTL_SEKUNDEN, name: 'lastSeen_ttl' }),
    ])
  }
  await indexBereit
  return col
}

export async function schreibeHerzschlag(jetzt: Date = new Date()): Promise<void> {
  const col = await herzschlagCollection()
  await col.updateOne(
    { workerId: prozessKennung() },
    {
      $set: { pool: getJobsWorkerPoolId(), pid: process.pid, host: hostname(), lastSeen: jetzt },
      $setOnInsert: { startedAt: jetzt },
    },
    { upsert: true },
  )
}

/**
 * Startet den Herzschlag dieses Prozesses (idempotent). Der erste Schlag geht sofort
 * raus; der Timer haelt den Prozess nicht am Leben (`unref`).
 */
export function starteHerzschlag(): void {
  if (g.__ksJobsHerzschlagTimer__) return
  const { intervallMs } = herzschlagSchwellen()
  const schlag = () => {
    schreibeHerzschlag().catch((err: unknown) => {
      FileLogger.error('jobs-worker', 'Herzschlag konnte nicht geschrieben werden', {
        workerId: prozessKennung(),
        err: err instanceof Error ? err.message : String(err),
      })
    })
  }
  schlag()
  const timer = setInterval(schlag, intervallMs)
  timer.unref?.()
  g.__ksJobsHerzschlagTimer__ = timer
}

/** Welche der genannten Prozess-Kennungen haben einen Herzschlag juenger als `totNachMs`? */
export async function lebendeWorkerIds(ids: string[], totNachMs: number, jetzt: Date): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const col = await herzschlagCollection()
  const cutoff = new Date(jetzt.getTime() - totNachMs)
  const rows = await col
    .find({ workerId: { $in: ids }, lastSeen: { $gte: cutoff } }, { projection: { workerId: 1, _id: 0 } })
    .toArray()
  return new Set(rows.map((r) => r.workerId))
}
