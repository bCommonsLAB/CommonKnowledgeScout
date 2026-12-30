/**
 * Fern-Aufrufe der Auftraege (Welle H4) an der Web-Instanz: Lesen gibt nur
 * eigene Auftraege der Library heraus, ohne Geheimnis und Lauf-Parameter;
 * Abbrechen und Neu-Einreihen verlangen Mitgestalten (Leserin 403, Co-Creator
 * und Besitzerin duerfen), fremde Library 403, `$`-Schluessel 400.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => {
  const basis = (await import('../db/mongo-attrappe')).mongoServiceAttrappe()
  const { p4Attrappe } = await import('../db/mongo-attrappe-p4')
  const P4 = new Set(['external_jobs', 'worker_heartbeats'])
  return { ...basis, getCollection: async (name: string) => (P4.has(name) ? p4Attrappe.sammlung(name) : basis.getCollection(name)) }
})

const h = vi.hoisted(() => ({
  eigene: new Map<string, string[]>(),
  geteilte: new Map<string, Array<{ id: string; accessRole: string }>>(),
  rollen: new Map<string, string>(),
  ticks: 0,
}))
vi.mock('@/lib/services/library-service', () => {
  const lib = (id: string) => ({ id, label: id, type: 'local', path: '', isEnabled: true, config: {} })
  const alle = (email: string) => [...(h.eigene.get(email) ?? []), ...(h.geteilte.get(email) ?? []).map((l) => l.id)]
  return {
    LibraryService: {
      getInstance: () => ({
        getLibrary: async (email: string, id: string) => (alle(email).includes(id) ? lib(id) : null),
        isOwner: async (email: string, id: string) => (h.eigene.get(email) ?? []).includes(id),
      }),
    },
  }
})
vi.mock('@/lib/repositories/library-members-repo', () => ({
  getActiveMemberRole: async (libraryId: string, email: string) => h.rollen.get(`${libraryId}|${email}`) ?? null,
  isLibraryOwner: async (libraryId: string, email: string) => (h.eigene.get(email) ?? []).includes(libraryId),
}))
vi.mock('@/lib/external-jobs-worker', () => ({ ExternalJobsWorker: { tickNow: async () => { h.ticks += 1 } } }))

import { attrappe } from '../db/mongo-attrappe'
import { p4Attrappe } from '../db/mongo-attrappe-p4'
import { ABBRUCH_VON_HAND_CODE } from '@/lib/external-jobs/job-abbruch-waechter'
import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { beantworteFernAufruf } from '@/lib/geraete/fern-route'
import { anfrageStellen, codeEinloesen } from '@/lib/geraete/geraete-schluessel-service'
import { challengeAus, neuesPruefwort } from '@/lib/geraete/geraete-format'
import { auftrag } from '../repositories/external-jobs-fixtures'

const PERSON = 'person@example.org'
const ANDERE = 'andere@example.org'
const repo = new ExternalJobsRepository()

async function schluessel(): Promise<string> {
  const pruefwort = neuesPruefwort()
  return (await codeEinloesen(await anfrageStellen(PERSON, 'Rechner', challengeAus(pruefwort)), pruefwort)).schluessel
}

async function rufe(s: string, aufruf: string, argumente: Record<string, unknown>): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await beantworteFernAufruf(new Request('http://web.test/api/geraete/fern', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s}` },
    body: JSON.stringify({ aufruf, argumente }),
  }))
  return { status: res.status, body: (await res.json()) as Record<string, unknown> }
}

async function anlegen(jobId: string, libraryId: string, mehr: Parameters<typeof auftrag>[1] = {}): Promise<void> {
  await repo.create(auftrag(jobId, { libraryId, userEmail: PERSON, correlation: { jobId, libraryId, source: { itemId: `d-${jobId}`, name: `${jobId}.pdf` }, options: { geheim: 1 } }, ...mehr }))
}

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  attrappe.leeren(); p4Attrappe.leeren()
  h.eigene.clear(); h.geteilte.clear(); h.rollen.clear(); h.ticks = 0
  h.eigene.set(PERSON, ['lib-eigen'])
  h.geteilte.set(PERSON, [{ id: 'lib-ko', accessRole: 'co-creator' }, { id: 'lib-lesen', accessRole: 'reader' }])
  h.rollen.set(`lib-ko|${PERSON}`, 'co-creator')
  h.eigene.set(ANDERE, ['lib-fremd'])
  for (const lib of ['lib-eigen', 'lib-ko', 'lib-lesen']) await anlegen(`w-${lib}`, lib)
  await anlegen('f-lib-eigen', 'lib-eigen', { status: 'failed' })
  await repo.create(auftrag('fremd-1', { libraryId: 'lib-eigen', userEmail: ANDERE }))
  await repo.create(auftrag('x-fremd', { libraryId: 'lib-fremd', userEmail: ANDERE }))
})

describe('auftraege lesen', () => {
  it('liste: nur eigene Auftraege der Library, ohne Geheimnis, Parameter und Optionen, Person verborgen', async () => {
    const s = await schluessel()
    const { status, body } = await rufe(s, 'auftraege.liste', { libraryId: 'lib-eigen', skip: 0, limit: 20 })
    expect(status).toBe(200)
    const items = body.items as Array<Record<string, unknown>>
    expect(items.map((j) => j.jobId).sort()).toEqual(['f-lib-eigen', 'w-lib-eigen'])
    expect(body.total).toBe(2)
    const text = JSON.stringify(body)
    expect(text).not.toContain('jobSecretHash')
    expect(text).not.toContain('parameters')
    expect(text).not.toContain('geheim')
    expect(text).not.toContain(PERSON)
    expect(items[0].userEmail).toBe('@person')
  })

  it('Leserin sieht ihre Auftraege; ein fremder Auftrag ist null', async () => {
    const s = await schluessel()
    expect((await rufe(s, 'auftraege.liste', { libraryId: 'lib-lesen', skip: 0, limit: 5 })).body.total).toBe(1)
    expect((await rufe(s, 'auftraege.lesen', { libraryId: 'lib-eigen', jobId: 'fremd-1' })).body).toBeNull()
    expect((await rufe(s, 'auftraege.lesen', { libraryId: 'lib-eigen', jobId: 'w-lib-eigen' })).body).toMatchObject({ jobId: 'w-lib-eigen', status: 'queued' })
  })

  it('fremde Library 403, $-Schluessel und unbekannter Status 400', async () => {
    const s = await schluessel()
    expect(await rufe(s, 'auftraege.liste', { libraryId: 'lib-fremd', skip: 0, limit: 5 })).toMatchObject({ status: 403, body: { fehler: 'kein-zugriff' } })
    expect((await rufe(s, 'auftraege.liste', { libraryId: 'lib-eigen', skip: 0, limit: 5, q: { $regex: '.*' } })).status).toBe(400)
    expect((await rufe(s, 'auftraege.liste', { libraryId: 'lib-eigen', skip: 0, limit: 5, status: ['$ne'] })).status).toBe(400)
    expect((await rufe(s, 'auftraege.lesen', { libraryId: 'lib-eigen', jobId: { $gt: '' } })).status).toBe(400)
    expect((await rufe(s, 'auftraege.neuester', { libraryId: 'lib-eigen', nach: 'ergebnis-id', itemId: 'x' })).status).toBe(400)
  })
})

describe('auftraege steuern', () => {
  it('Leserin darf nicht abbrechen und nicht neu einreihen', async () => {
    const s = await schluessel()
    expect(await rufe(s, 'auftraege.abbrechen', { libraryId: 'lib-lesen', jobId: 'w-lib-lesen' })).toMatchObject({ status: 403, body: { fehler: 'kein-zugriff' } })
    expect((await rufe(s, 'auftraege.neuEinreihen', { libraryId: 'lib-lesen', jobId: 'w-lib-lesen' })).status).toBe(403)
    expect((await repo.get('w-lib-lesen'))?.status).toBe('queued')
  })

  it('Co-Creator bricht ab; die Web-Instanz nennt das Geraet', async () => {
    const s = await schluessel()
    expect(await rufe(s, 'auftraege.abbrechen', { libraryId: 'lib-ko', jobId: 'w-lib-ko' })).toMatchObject({
      status: 200, body: { ok: true, ergebnis: 'erledigt', status: 'failed' },
    })
    const job = await repo.get('w-lib-ko')
    expect(job).toMatchObject({ status: 'failed', error: { code: ABBRUCH_VON_HAND_CODE } })
    expect(job?.error?.message).toContain('verbundene Gerät')
  })

  it('Besitzerin reiht neu ein, der Worker der Web-Instanz wird angestossen', async () => {
    const s = await schluessel()
    expect(await rufe(s, 'auftraege.neuEinreihen', { libraryId: 'lib-eigen', jobId: 'f-lib-eigen' })).toMatchObject({
      status: 200, body: { ok: true, ergebnis: 'erledigt', status: 'queued' },
    })
    expect(h.ticks).toBe(1)
  })

  it('fremder Auftrag in der eigenen Library: nicht gefunden, unveraendert; fremde Library 403', async () => {
    const s = await schluessel()
    expect((await rufe(s, 'auftraege.abbrechen', { libraryId: 'lib-eigen', jobId: 'fremd-1' })).body).toMatchObject({ ok: true, ergebnis: 'nicht-gefunden', status: null })
    expect((await repo.get('fremd-1'))?.status).toBe('queued')
    expect((await rufe(s, 'auftraege.abbrechen', { libraryId: 'lib-fremd', jobId: 'x-fremd' })).status).toBe(403)
    expect((await repo.get('x-fremd'))?.status).toBe('queued')
  })
})
