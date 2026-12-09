/**
 * Geraete-Seite, Welle H4b: Ein neuer Auftrag fuer eine verbundene Library
 * entsteht in der Datenbank dieses Geraets (PGlite) und im Pool dieser
 * Installation — nur fuer Besitzerin/Co-Creator, Dateien bei den Helfern mit
 * bestandener Pruefung, Audio/Video/PDF/Office (H4b-2), Transkribieren und Transformation (H4b-3),
 * Index (H4b-4, E17 a), kein erzeugtes Cover-Bild. Alles andere wirft
 * laut, ohne Netz. Die Liste fuehrt Auftraege beider Orte zusammen;
 * Neu-Einreihen eines Geraete-Auftrags bleibt auf dem Geraet.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db/postgres', async (original) => (await import('../repositories/pg-zustand')).postgresMitTestDatenbank(await original()))

import { LOCAL_OWNER_EMAIL } from '@/lib/auth/local-owner'
import { fernText } from '@/lib/geraete/fern-daten'
import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { auftraegeDerLibrary } from '@/lib/repositories/auftraege-der-library'
import { datenortWieNachNeustart } from '@/lib/verbindung/datenort-merken'
import { BRUECKE_SCHLUESSEL, type GeraeteBruecke } from '@/lib/verbindung/geraete-bruecke'
import { schreibeVerbindung, type GemerkteLibrary } from '@/lib/verbindung/verbindung-ablage'
import type { ExternalJob } from '@/types/external-job'
import { auftrag, p4Treiber, uhr, zeitlupe } from '../repositories/external-jobs-fixtures'

const WEB = 'https://web.example.org'
const ORDNER = '/daten/buero'
const POOL = 'electron-test-pool'
const aufrufe: string[] = []
let webListe: unknown[] = []

const pglite = p4Treiber()[1]
beforeAll(() => pglite.oeffnen(), 60_000)
afterAll(() => pglite.schliessen())

function helfer(mehr: Partial<GemerkteLibrary> = {}): GemerkteLibrary {
  return {
    id: 'buero', label: 'Büro', rolle: 'co-creator', auchAufDiesemGeraet: false,
    steckbrief: { id: 'buero', type: 'helfer' },
    dateien: {
      pfad: ORDNER, gewaehltAm: '2026-12-08T10:00:00.000Z',
      pruefung: { pfad: ORDNER, am: '2026-12-08T10:01:00.000Z', ergebnis: 'gleich', meldung: 'ok', zahlen: { stichprobe: 3, gleich: 3, abweichend: 0, fehlend: 0, ohnePfad: 0 } },
    },
    ...mehr,
  }
}

async function verbinde(library: GemerkteLibrary): Promise<void> {
  let inhalt: string | null = null
  const b: GeraeteBruecke = {
    ablageSicher: () => true,
    ablageLesen: async () => inhalt,
    ablageSchreiben: async (s: string) => { inhalt = s },
    ablageLoeschen: async () => { inhalt = null },
    anmeldeFenster: async () => { throw new Error('nicht gebraucht') },
  }
  ;(globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL] = b
  await schreibeVerbindung(b, {
    fassung: 1, adresse: WEB, kennung: 'geraet-1', geraetName: 'Rechner', schluessel: `ksg_${'a'.repeat(64)}`,
    verbundenAm: '2026-12-07T10:00:00.000Z', libraries: [library],
  })
  datenortWieNachNeustart()
}

/** Transkription eines Audios, wie `/api/pipeline/process` sie anlegt, ohne Transformation und Index. */
function transkription(jobId: string, mehr: Partial<ExternalJob> = {}): Omit<ExternalJob, 'createdAt' | 'updatedAt'> {
  return auftrag(jobId, {
    libraryId: 'buero', userEmail: LOCAL_OWNER_EMAIL, job_type: 'audio',
    correlation: { jobId, libraryId: 'buero', source: { itemId: `datei-${jobId}`, name: `${jobId}.mp3`, mediaType: 'audio' } },
    parameters: { phases: { extract: true, template: false, ingest: false }, freigabe: 'intern' },
    ...mehr,
  })
}

beforeEach(async () => {
  await pglite.leeren()
  vi.stubEnv('KS_DB_MODE', 'postgres')
  vi.stubEnv('JOBS_WORKER_POOL_ID', POOL)
  aufrufe.length = 0
  webListe = []
  vi.stubGlobal('fetch', vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const { aufruf } = JSON.parse(String(init?.body)) as { aufruf: string }
    aufrufe.push(aufruf)
    const antworten: Record<string, unknown> = {
      'auftraege.liste': { items: webListe, total: webListe.length },
      'auftraege.zaehlen': { running: webListe.length },
      'auftraege.lesen': null,
      'auftraege.neuEinreihen': { ok: true, ergebnis: 'nicht-gefunden', status: null },
    }
    return new Response(fernText(antworten[aufruf] ?? null), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }))
  await verbinde(helfer())
})

afterEach(() => {
  datenortWieNachNeustart()
  delete (globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL]
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('Auftraege auf dem Geraet anlegen (H4b)', () => {
  it('eine Transkription entsteht in der eigenen Datenbank, im Pool dieser Installation, ohne Netz', async () => {
    const repo = new ExternalJobsRepository()
    await repo.create(transkription('a1'))
    expect(aufrufe).toHaveLength(0)
    const job = await repo.get('a1')
    expect(job).toMatchObject({ jobId: 'a1', libraryId: 'buero', job_type: 'audio', workerPoolId: POOL, status: 'queued' })
    await repo.create(transkription('v1', { job_type: 'video' }))
    expect((await repo.get('v1'))?.job_type).toBe('video')
  })

  it('die Liste fuehrt Auftraege des Geraets und der Web-Instanz zusammen, neueste zuerst', async () => {
    const repo = new ExternalJobsRepository()
    zeitlupe()
    uhr(10); await repo.create(transkription('hier'))
    webListe = [{
      jobId: 'dort', job_type: 'pdf', operation: 'extract', worker: 'secretary', status: 'running', libraryId: 'buero',
      userEmail: '@person', correlation: { jobId: 'dort', libraryId: 'buero' },
      createdAt: new Date(Date.UTC(2026, 11, 6, 10, 5)), updatedAt: new Date(Date.UTC(2026, 11, 6, 10, 20)),
    }]
    const r = await repo.listByUserWithFilters(LOCAL_OWNER_EMAIL, { libraryId: 'buero', page: 1, limit: 10 })
    expect(r.items.map((j) => j.jobId)).toEqual(['dort', 'hier'])
    expect(r.total).toBe(2)
    // H4b-2: Die Liste nennt die Auftraege dieses Geraets (Trace und Loeschen im Panel).
    expect(r.aufDiesemGeraet).toEqual(['hier'])
    expect(await repo.countByStatus(LOCAL_OWNER_EMAIL, { libraryId: 'buero' })).toMatchObject({ queued: 1, running: 1, total: 2 })
    // Ein Auftrag des Geraets wird auf dem Geraet gelesen, nicht an der Web-Instanz.
    aufrufe.length = 0
    expect((await (await auftraegeDerLibrary('buero')).holen(LOCAL_OWNER_EMAIL, 'hier'))?.jobId).toBe('hier')
    expect(aufrufe).toEqual([])
  })

  it('neu einreihen eines Geraete-Auftrags bleibt auf dem Geraet; ein fremder geht an die Web-Instanz', async () => {
    const repo = new ExternalJobsRepository()
    await repo.create(transkription('f1', { status: 'failed', error: { code: 'x', message: 'kaputt' } }))
    const a = await auftraegeDerLibrary('buero')
    expect(await a.neuEinreihen(LOCAL_OWNER_EMAIL, 'f1')).toEqual({ ergebnis: 'erledigt', status: 'queued' })
    expect(aufrufe).toEqual([])
    expect(await a.neuEinreihen(LOCAL_OWNER_EMAIL, 'unbekannt')).toEqual({ ergebnis: 'nicht-gefunden', status: null })
    expect(aufrufe).toEqual(['auftraege.neuEinreihen'])
  })

  it('PDF und Office entstehen auf dem Geraet (H4b-2), ohne Netz', async () => {
    const repo = new ExternalJobsRepository()
    for (const art of ['pdf', 'office'] as const) {
      await repo.create(transkription(`x-${art}`, { job_type: art }))
      expect(await repo.get(`x-${art}`)).toMatchObject({ job_type: art, workerPoolId: POOL, status: 'queued' })
    }
    expect(aufrufe).toHaveLength(0)
  })

  it('Bild und Text bleiben laut gesperrt', async () => {
    const repo = new ExternalJobsRepository()
    for (const art of ['image', 'text'] as const) {
      await expect(repo.create(transkription(`x-${art}`, { job_type: art }))).rejects.toThrow(/führt dieses Gerät noch nicht aus.*Audio, Video, PDF und Office/)
    }
    expect(await repo.get('x-image')).toBeNull()
  })

  it('Transformation (H4b-3): mit Transkription oder allein auf vorhandenem Transkript, ohne Netz', async () => {
    const repo = new ExternalJobsRepository()
    await repo.create(transkription('t1', { parameters: { phases: { extract: true, template: true, ingest: false }, freigabe: 'intern' } }))
    await repo.create(transkription('t2', { job_type: 'pdf', parameters: { phases: { extract: false, template: true, ingest: false } } }))
    expect(await repo.get('t1')).toMatchObject({ workerPoolId: POOL, status: 'queued' })
    expect(await repo.get('t2')).toMatchObject({ workerPoolId: POOL, status: 'queued' })
    expect(aufrufe).toHaveLength(0)
  })

  it('Index (H4b-4, E17 a): mit allen Phasen, ohne Angabe oder allein; ohne Netz', async () => {
    const repo = new ExternalJobsRepository()
    await repo.create(transkription('i1', { parameters: { phases: { extract: true, template: true, ingest: true } } }))
    await repo.create(transkription('i2', { parameters: {} }))
    await repo.create(transkription('i3', { job_type: 'pdf', parameters: { phases: { extract: false, template: false, ingest: true }, freigabe: 'intern' } }))
    for (const id of ['i1', 'i2', 'i3']) expect(await repo.get(id)).toMatchObject({ workerPoolId: POOL, status: 'queued' })
    expect(aufrufe).toHaveLength(0)
  })

  it('Auftrag ohne Phase und Cover-Bild erzeugen bleiben laut gesperrt', async () => {
    const repo = new ExternalJobsRepository()
    await expect(repo.create(transkription('n1', { parameters: { phases: { extract: false, template: false, ingest: false } } }))).rejects.toThrow(/tut nichts/)
    await expect(
      repo.create(transkription('c1', { parameters: { phases: { extract: true, template: true, ingest: true }, generateCoverImage: true } })),
    ).rejects.toThrow(/Cover-Bild/)
    for (const id of ['n1', 'c1']) expect(await repo.get(id)).toBeNull()
    expect(aufrufe).toHaveLength(0)
  })

  it('nur lesen, fremder Speicher, kein Ordner oder nicht bestandene Pruefung: laut gesperrt', async () => {
    const repo = new ExternalJobsRepository()
    await verbinde(helfer({ rolle: 'reader' }))
    await expect(repo.create(transkription('r1'))).rejects.toThrow(/Besitzerin und Co-Creators/)
    await verbinde(helfer({ steckbrief: { id: 'buero', type: 'onedrive' } }))
    await expect(repo.create(transkription('r2'))).rejects.toThrow(/nicht bei den Helfern/)
    await verbinde(helfer({ dateien: undefined }))
    await expect(repo.create(transkription('r3'))).rejects.toThrow(/nicht frei/)
    const abweichend = helfer()
    abweichend.dateien = { ...abweichend.dateien!, pruefung: { ...abweichend.dateien!.pruefung!, ergebnis: 'abweichend' } }
    await verbinde(abweichend)
    await expect(repo.create(transkription('r4'))).rejects.toThrow(/nicht frei/)
    expect(aufrufe).toHaveLength(0)
  })
})
