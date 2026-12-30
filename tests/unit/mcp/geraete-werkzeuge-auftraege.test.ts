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
      isOwner: async () => false,
      getUserLibraries: async () => [],
      getLibraryById: async (id: string) => (id === 'buero' ? (await import('./geraet-aufbau')).STECKBRIEF : null),
      getLibrary: async (_email: string, id: string) => (id === 'buero' ? (await import('./geraet-aufbau')).STECKBRIEF : null),
    }),
  },
}))

import { fernText } from '@/lib/geraete/fern-daten'
import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { WERKZEUG_RECHTE } from '@/lib/mcp/werkzeug-rechte'
import { p4Treiber } from '../repositories/external-jobs-fixtures'
import { GEPRUEFT, ausfuehren, ordnerAbbauen, ordnerAufbauen, text } from './geraet-aufbau'

const POOL = 'electron-test-pool'
const B = { begruendung: 'Prüffall H6b: Auftrag auf dem Gerät' }
const aufrufe: string[] = []
let ordner: string
let mitTranskript = false

function twinMitTranskript(sourceId: string) {
  return {
    sourceId, libraryId: 'buero', sourceName: 'vortrag.mp3', parentId: 'root',
    artifacts: {
      transcript: { markdown: 'Gesprochenes Wort.', updatedAt: '2026-12-01T10:00:00.000Z' },
      transformation: { 'vortrag-de': { de: { markdown: '---\ntitle: T\n---\nText', updatedAt: '2026-12-01T11:00:00.000Z', templateName: 'vortrag-de', targetLanguage: 'de' } } },
    },
  }
}

const pglite = p4Treiber()[1]
beforeAll(() => pglite.oeffnen(), 60_000)
afterAll(() => pglite.schliessen())

beforeEach(async () => {
  await pglite.leeren()
  vi.stubEnv('KS_DB_MODE', 'postgres')
  vi.stubEnv('JOBS_WORKER_POOL_ID', POOL)
  aufrufe.length = 0
  protokoll.length = 0
  mitTranskript = false
  vi.stubGlobal('fetch', vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const { aufruf, argumente } = JSON.parse(String(init?.body)) as { aufruf: string; argumente: { sourceIds?: string[] } }
    aufrufe.push(aufruf)
    const antworten: Record<string, unknown> = {
      'auftraege.liste': { items: [], total: 0 },
      'auftraege.zaehlen': { running: 0 },
      'auftraege.lesen': null,
      // H6c: Twins mit Transkript, wenn der Test es will (Transformation einer erschlossenen Datei).
      'twins.liesViele': mitTranskript ? (argumente.sourceIds ?? []).map(twinMitTranskript) : [],
    }
    if (!(aufruf in antworten) && !aufruf.startsWith('twins.') && !aufruf.startsWith('vorlagen.')) throw new Error(`unerwarteter Aufruf ${aufruf}`)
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
    expect([...GEPRUEFT.auftraege].map((n) => [n, WERKZEUG_RECHTE.get(n)?.stufe])).toEqual([
      ['quelle_erschliessen', 'mitgestalten'], ['job_status', 'lesen'], ['job_liste', 'lesen'], ['job_abbrechen', 'mitgestalten'],
      ['transformation_starten', 'mitgestalten'],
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

describe('transformation_starten auf dem Geraet (H6c)', () => {
  it('steht auf der Liste und verlangt Mitgestalten', () => {
    expect(WERKZEUG_RECHTE.get('transformation_starten')?.stufe).toBe('mitgestalten')
  })

  it('legt den Auftrag wie der Dialog der App an: Art der Quelle, nur Transformation, auf diesem Geraet', async () => {
    mitTranskript = true
    const r = await ausfuehren('transformation_starten', { quellPfad: 'Vortraege/vortrag.mp3', template: 'neu-de', ingest: false, ...B })
    expect(r.isError ?? false, text(r)).toBe(false)
    const jobId = JSON.stringify(JSON.parse(text(r))).match(/"jobId":"([^"]+)"/)?.[1] ?? ''
    const job = await new ExternalJobsRepository().get(jobId)
    expect(job).toMatchObject({ libraryId: 'buero', job_type: 'audio', workerPoolId: POOL, status: 'queued' })
    expect(job?.parameters).toMatchObject({ template: 'neu-de', phases: { extract: false, template: true, ingest: false } })
    expect((job?.parameters as { generateCoverImage?: unknown }).generateCoverImage ?? false).toBe(false)
    expect(protokoll).toEqual([])
  })

  it('ohne Transkript: Fehler, kein Auftrag', async () => {
    const r = await ausfuehren('transformation_starten', { quellPfad: 'Vortraege/vortrag.mp3', template: 'neu-de', ingest: false, ...B })
    expect(text(r)).toMatch(/Kein Transkript/)
  })

  it('Markdown-Quelle (Auftragsart text): Fehler mit Klartext, kein Auftrag', async () => {
    mitTranskript = true
    const r = await ausfuehren('transformation_starten', { quellPfad: 'Vortraege/notiz.md', template: 'neu-de', ingest: false, ...B })
    expect(text(r)).toMatch(/Markdown bzw\. eine Sammeldatei.*führt das Gerät noch nicht aus/)
  })
})

describe('Twins und Index ueber das Geraet (H6c)', () => {
  it('Rechte: Lesen fuer artefakt_lesen und twins_pruefen, Einrichten fuer index_aktualisieren (BR1: ganze Ordner neu einlesen)', () => {
    expect([...GEPRUEFT.twinsUndIndex].map((n) => WERKZEUG_RECHTE.get(n)?.stufe)).toEqual(['lesen', 'lesen', 'einrichten'])
  })

  it('artefakt_lesen findet die Quelle im Ordner und liest das Transkript ueber die Leitung', async () => {
    mitTranskript = true
    const r = await ausfuehren('artefakt_lesen', { pfad: 'Vortraege/vortrag.mp3', art: 'transkript' })
    expect(JSON.parse(text(r))).toMatchObject({ quelle: 'vortrag.mp3', art: 'transkript', text: 'Gesprochenes Wort.' })
  })

  it('twins_pruefen prueft den Ordner dieses Rechners, ohne zu schreiben', async () => {
    mitTranskript = true
    const r = await ausfuehren('twins_pruefen', { pfad: 'Vortraege' })
    expect(r.isError ?? false, text(r)).toBe(false)
    expect(JSON.parse(text(r))).toMatchObject({ libraryId: 'buero', modus: 'check' })
    expect(aufrufe.filter((a) => a.startsWith('twins.') && !a.startsWith('twins.lies'))).toEqual([])
  })

  it('index_aktualisieren legt den Index-Auftrag auf diesem Geraet an', async () => {
    mitTranskript = true
    const id = (JSON.parse(text(await ausfuehren('pfad_aufloesen', { pfad: 'Vortraege/vortrag.mp3', erwartet: 'datei' }))) as { id: string }).id
    const r = await ausfuehren('index_aktualisieren', { sourceIds: [id], nurPublizierte: false, ...B })
    const jobId = JSON.stringify(JSON.parse(text(r))).match(/"jobId":"([^"]+)"/)?.[1] ?? ''
    const job = await new ExternalJobsRepository().get(jobId)
    expect(job).toMatchObject({ libraryId: 'buero', job_type: 'audio', workerPoolId: POOL })
    expect((job?.parameters as { phases?: unknown }).phases).toMatchObject({ extract: false, template: false, ingest: true })
    expect(protokoll).toEqual([])
  })
})
