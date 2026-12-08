/**
 * Welle H4b-2, Online-Verhalten unveraendert (Owner 08.12.2026): Auf der
 * Web-Instanz (keine Verbindung, keine Geraete-Bruecke), fuer MongoDB und
 * PostgreSQL:
 * - Die Auftragsliste einer Library kommt nur aus der eigenen Datenbank und
 *   traegt keine Markierung „auf diesem Geraet“ (die Antwort der Liste und
 *   damit das Panel bleiben wie vorher).
 * - Ein PDF-Auftrag mit Transformation und Index wird angelegt wie vorher.
 * - Bild-Uploads bleiben in der eigenen Ablage (`bildAblageDerLibrary`).
 * - Der neue Fern-Aufruf ist nur ueber die Fern-Route mit Geraete-Schluessel
 *   erreichbar (`fern-schreiben.test.ts`), die Rueckruf-Route ist unveraendert.
 * Die Bild-Uploads selbst prueft `tests/unit/media/bild-ablage-web-instanz.test.ts`.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe-p4')).mongoServiceAttrappeP4())
vi.mock('@/lib/db/postgres', async (original) => (await import('../repositories/pg-zustand')).postgresMitTestDatenbank(await original()))

import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { bildAblageDerLibrary } from '@/lib/media/bild-ablage-der-library'
import { auftraegeDerLibrary } from '@/lib/repositories/auftraege-der-library'
import { datenortWieNachNeustart } from '@/lib/verbindung/datenort-merken'
import { NUTZER, auftrag, p4Treiber, uhr, zeitlupe } from '../repositories/external-jobs-fixtures'

const fetchSpion = vi.fn(async () => new Response('null'))
const repo = new ExternalJobsRepository()

describe.each(p4Treiber())('Web-Instanz ($name): Online-Verhalten unveraendert (H4b-2)', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(async () => {
    datenortWieNachNeustart()
    vi.stubGlobal('fetch', fetchSpion)
    fetchSpion.mockClear()
    await treiber.leeren()
    zeitlupe()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('PDF mit Transformation und Index wird angelegt wie vorher, ohne Netz', async () => {
    uhr(1)
    await repo.create(auftrag('p1', { parameters: { phases: { extract: true, template: true, ingest: true } } }))
    expect(await repo.get('p1')).toMatchObject({ job_type: 'pdf', status: 'queued' })
    expect(fetchSpion).not.toHaveBeenCalled()
  })

  it('die Liste der Library hat keine Markierung „auf diesem Geraet“', async () => {
    uhr(1); await repo.create(auftrag('w1'))
    uhr(2); await repo.create(auftrag('o1', { job_type: 'office' }))
    const r = await repo.listByUserWithFilters(NUTZER, { libraryId: 'lib-a', page: 1, limit: 10 })
    expect(r.items.map((j) => j.jobId)).toEqual(['o1', 'w1'])
    expect(r).not.toHaveProperty('aufDiesemGeraet')
    const naht = await (await auftraegeDerLibrary('lib-a')).liste(NUTZER, {}, { skip: 0, limit: 10 })
    expect(naht).not.toHaveProperty('aufDiesemGeraet')
    expect(fetchSpion).not.toHaveBeenCalled()
  })

  it('Bilder bleiben in der Ablage dieser Instanz', async () => {
    expect(await bildAblageDerLibrary('lib-a')).toEqual({ art: 'diese-instanz' })
    expect(fetchSpion).not.toHaveBeenCalled()
  })
})
