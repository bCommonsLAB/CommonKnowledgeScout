/**
 * Welle H6b: Auftraege ueber das Geraet. `quelle_erschliessen` legt den
 * Auftrag in der Datenbank DIESES Geraets an (H4b, PGlite, Pool dieser
 * Installation); `job_status`, `job_liste` und `job_abbrechen` finden ihn
 * dort. Das Protokoll schreibt das Geraet nicht. Die Web-Instanz ist ein
 * Fetch-Stummel, der jeden Aufruf mitschreibt.
 */
import { writeFile } from 'fs/promises'
import * as path from 'path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db/postgres', async (original) => (await import('../repositories/pg-zustand')).postgresMitTestDatenbank(await original()))
const protokoll = vi.hoisted(() => [] as unknown[])
vi.mock('@/lib/repositories/aktions-protokoll-repo', () => ({
  MAX_BEGRUENDUNG: 500,
  protokolliereAktion: async (eintrag: unknown) => { protokoll.push(eintrag) },
}))
vi.mock('@/lib/services/library-service', () => ({
  LibraryService: {
    getInstance: () => ({
      getUserLibraries: async () => [],
      getLibraryById: async (id: string) => (id === 'buero' ? (await import('./geraet-aufbau')).STECKBRIEF : null),
      getLibrary: async (_email: string, id: string) => (id === 'buero' ? (await import('./geraet-aufbau')).STECKBRIEF : null),
    }),
  },
}))

import { fernText } from '@/lib/geraete/fern-daten'
import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { GERAETE_WERKZEUGE } from '@/lib/mcp/geraete-werkzeuge'
import { p4Treiber } from '../repositories/external-jobs-fixtures'
import { GEPRUEFT, ausfuehren, ordnerAbbauen, ordnerAufbauen, text } from './geraet-aufbau'

const POOL = 'electron-test-pool'
const B = { begruendung: 'Prüffall H6b: Auftrag auf dem Gerät' }
const aufrufe: string[] = []
let ordner: string

const pglite = p4Treiber()[1]
beforeAll(() => pglite.oeffnen(), 60_000)
afterAll(() => pglite.schliessen())

beforeEach(async () => {
  await pglite.leeren()
  vi.stubEnv('KS_DB_MODE', 'postgres')
  vi.stubEnv('JOBS_WORKER_POOL_ID', POOL)
  aufrufe.length = 0
  protokoll.length = 0
  vi.stubGlobal('fetch', vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const { aufruf } = JSON.parse(String(init?.body)) as { aufruf: string }
    aufrufe.push(aufruf)
    const antworten: Record<string, unknown> = {
      'auftraege.liste': { items: [], total: 0 },
      'auftraege.zaehlen': { running: 0 },
      'auftraege.lesen': null,
    }
    if (!(aufruf in antworten) && !aufruf.startsWith('twins.')) throw new Error(`unerwarteter Aufruf ${aufruf}`)
    return new Response(fernText(antworten[aufruf] ?? []), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }))
  ordner = await ordnerAufbauen()
  await writeFile(path.join(ordner, 'Vortraege', 'vortrag.mp3'), Buffer.from('ID3-ton'))
})

afterEach(async () => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  await ordnerAbbauen(ordner)
})

async function erschliessen(): Promise<string> {
  const r = await ausfuehren('quelle_erschliessen', { quellPfad: 'Vortraege/vortrag.mp3', template: 'nur_transkript', ingest: false, ...B })
  expect(r.isError ?? false, text(r)).toBe(false)
  const jobId = JSON.stringify(JSON.parse(text(r))).match(/"jobId":"([^"]+)"/)?.[1]
  if (!jobId) throw new Error(`keine jobId in ${text(r)}`)
  return jobId
}

describe('Auftraege ueber das Geraet (H6b)', () => {
  it('die Auftrags-Werkzeuge der Liste: erschliessen und abbrechen verlangen Mitgestalten, ansehen Lesen', () => {
    expect([...GEPRUEFT.auftraege].map((n) => [n, GERAETE_WERKZEUGE.get(n)])).toEqual([
      ['quelle_erschliessen', 'mitgestalten'], ['job_status', 'lesen'], ['job_liste', 'lesen'], ['job_abbrechen', 'mitgestalten'],
    ])
  })

  it('quelle_erschliessen legt den Auftrag in der Datenbank dieses Geraets an, ohne eigenes Protokoll', async () => {
    const jobId = await erschliessen()
    expect(await new ExternalJobsRepository().get(jobId)).toMatchObject({ libraryId: 'buero', job_type: 'audio', workerPoolId: POOL, status: 'queued' })
    expect(protokoll).toEqual([])
  })

  it('job_status findet den Auftrag auf dem Geraet (mit libraryId, wie die Weiche ihn weiterleitet)', async () => {
    const jobId = await erschliessen()
    const r = await ausfuehren('job_status', { jobId })
    expect(JSON.parse(text(r))).toMatchObject({ jobId, status: 'queued', jobTyp: 'audio', datei: 'vortrag.mp3' })
  })

  it('job_liste nennt ihn, job_abbrechen bricht ihn ab', async () => {
    const jobId = await erschliessen()
    expect(text(await ausfuehren('job_liste', {}))).toContain(jobId)
    const ab = await ausfuehren('job_abbrechen', { jobId, ...B })
    expect(ab.isError ?? false, text(ab)).toBe(false)
    expect((await new ExternalJobsRepository().get(jobId))?.status).toBe('failed')
    expect(protokoll).toEqual([])
  })
})
