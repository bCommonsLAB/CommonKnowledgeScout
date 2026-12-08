/**
 * Geraete-Seite, Welle H4: Die Auftraege einer verbundenen Library kommen
 * ueber die dritte Umsetzung `webInstanz` von der Web-Instanz; Abbrechen und
 * Neu-Einreihen gehen dorthin; einen neuen Auftrag legt die App fuer eine
 * Library ohne Dateien bei den Helfern nicht an (laut, ohne Netz). Die
 * Web-Instanz ist ein Fetch-Stummel; ihre Rechte prueft
 * `tests/unit/geraete/fern-auftraege.test.ts`.
 *
 * Seit H4b fragt die Sicht auch die Datenbank dieses Geraets (Auftraege, die
 * es selbst ausfuehrt); hier eine leere PGlite. Die Zusammenfuehrung pruefen
 * `auftraege-beide.test.ts` und `geraet-auftraege-anlegen.test.ts`.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db/postgres', async (original) => (await import('../repositories/pg-zustand')).postgresMitTestDatenbank(await original()))

import { LOCAL_OWNER_EMAIL } from '@/lib/auth/local-owner'
import { fernText } from '@/lib/geraete/fern-daten'
import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { auftraegeDerLibrary } from '@/lib/repositories/auftraege-der-library'
import { datenortWieNachNeustart } from '@/lib/verbindung/datenort-merken'
import { WebInstanzFehler } from '@/lib/verbindung/fern-lesen'
import { BRUECKE_SCHLUESSEL, type GeraeteBruecke } from '@/lib/verbindung/geraete-bruecke'
import { schreibeVerbindung, type GemerkteLibrary } from '@/lib/verbindung/verbindung-ablage'
import { auftrag, p4Treiber } from '../repositories/external-jobs-fixtures'

const pglite = p4Treiber()[1]
beforeAll(() => pglite.oeffnen(), 60_000)
afterAll(() => pglite.schliessen())

const WEB = 'https://web.example.org'
const aufrufe: Array<{ aufruf: string; argumente: Record<string, unknown> }> = []
let antwort: () => Response

function json(status: number, inhalt: unknown): Response {
  return new Response(fernText(inhalt), { status, headers: { 'Content-Type': 'application/json' } })
}

const AUFTRAG_VON_DORT = {
  jobId: 'j1', job_type: 'pdf', operation: 'extract', worker: 'secretary', status: 'running', libraryId: 'fern-ko',
  userEmail: '@person', correlation: { jobId: 'j1', libraryId: 'fern-ko', source: { name: 'a.pdf' } },
  createdAt: new Date('2026-12-08T09:00:00Z'), updatedAt: new Date('2026-12-08T09:05:00Z'),
}

beforeEach(async () => {
  await pglite.leeren()
  vi.stubEnv('KS_DB_MODE', 'postgres')
  aufrufe.length = 0
  antwort = () => json(200, { ok: true, ergebnis: 'erledigt', status: 'failed' })
  vi.stubGlobal('fetch', vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    aufrufe.push(JSON.parse(String(init?.body)) as { aufruf: string; argumente: Record<string, unknown> })
    return antwort()
  }))
  let inhalt: string | null = null
  const b: GeraeteBruecke = {
    ablageSicher: () => true,
    ablageLesen: async () => inhalt,
    ablageSchreiben: async (s: string) => { inhalt = s },
    ablageLoeschen: async () => { inhalt = null },
    anmeldeFenster: async () => { throw new Error('nicht gebraucht') },
  }
  ;(globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL] = b
  const ko: GemerkteLibrary = { id: 'fern-ko', label: 'Gemeinsam', rolle: 'co-creator', auchAufDiesemGeraet: false }
  await schreibeVerbindung(b, {
    fassung: 1, adresse: WEB, kennung: 'geraet-1', geraetName: 'Rechner', schluessel: `ksg_${'a'.repeat(64)}`,
    verbundenAm: '2026-12-07T10:00:00.000Z', libraries: [ko],
  })
  datenortWieNachNeustart()
})

afterEach(() => {
  datenortWieNachNeustart()
  delete (globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL]
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('Auftraege einer verbundenen Library', () => {
  it('die Fassade liest die Liste an der Web-Instanz, ohne Adresse der Person', async () => {
    antwort = () => json(200, { items: [AUFTRAG_VON_DORT], total: 1 })
    const r = await new ExternalJobsRepository().listByUserWithFilters(LOCAL_OWNER_EMAIL, { libraryId: 'fern-ko', status: 'running', page: 2, limit: 10 })
    // H4b: Bis zum Ende der Seite von beiden Orten holen, dann mischen und schneiden.
    expect(aufrufe).toEqual([{ aufruf: 'auftraege.liste', argumente: { libraryId: 'fern-ko', status: ['running'], skip: 0, limit: 20 } }])
    expect(JSON.stringify(aufrufe)).not.toContain(LOCAL_OWNER_EMAIL)
    expect(r.total).toBe(1)
    expect(r.items).toHaveLength(0)
    const seite1 = await new ExternalJobsRepository().listByUserWithFilters(LOCAL_OWNER_EMAIL, { libraryId: 'fern-ko', status: 'running', page: 1, limit: 10 })
    expect(seite1.items[0]).toMatchObject({ jobId: 'j1', userEmail: LOCAL_OWNER_EMAIL, jobSecretHash: '', updatedAt: new Date('2026-12-08T09:05:00Z') })
  })

  it('abbrechen und neu einreihen gehen an die Web-Instanz', async () => {
    const a = await auftraegeDerLibrary('fern-ko')
    expect(await a.abbrechen(LOCAL_OWNER_EMAIL, 'j1', 'im Auftrags-Panel')).toEqual({ ergebnis: 'erledigt', status: 'failed' })
    antwort = () => json(200, { ok: true, ergebnis: 'unpassender-status', status: 'running' })
    expect(await a.neuEinreihen(LOCAL_OWNER_EMAIL, 'j1')).toEqual({ ergebnis: 'unpassender-status', status: 'running' })
    expect(aufrufe.map((x) => x.aufruf)).toEqual(['auftraege.abbrechen', 'auftraege.neuEinreihen'])
    expect(aufrufe[0].argumente).toEqual({ libraryId: 'fern-ko', jobId: 'j1' })
  })

  it('kein Recht an der Web-Instanz: Fehler mit Grund, kein stilles Ergebnis', async () => {
    antwort = () => json(403, { fehler: 'kein-zugriff', meldung: 'Mitgestalten ist Besitzerin und Co-Creators vorbehalten.' })
    const fehler = await (await auftraegeDerLibrary('fern-ko')).abbrechen(LOCAL_OWNER_EMAIL, 'j1', 'x').catch((e: unknown) => e)
    expect(fehler).toBeInstanceOf(WebInstanzFehler)
    expect((fehler as WebInstanzFehler).grund).toBe('kein-zugriff')
  })

  it('eine Antwort in falscher Form ist ein Fehler', async () => {
    antwort = () => json(200, { ok: true, ergebnis: 'vielleicht', status: null })
    await expect((await auftraegeDerLibrary('fern-ko')).neuEinreihen(LOCAL_OWNER_EMAIL, 'j1')).rejects.toThrow(/bestätigt das Steuern nicht/)
    antwort = () => json(200, { items: [{ jobId: 'j1', status: 'irgendwie' }], total: 1 })
    await expect((await auftraegeDerLibrary('fern-ko')).liste(LOCAL_OWNER_EMAIL, {}, { skip: 0, limit: 5 })).rejects.toThrow(/kein Auftrag/)
  })

  it('einen neuen Auftrag legt die App fuer eine Library ohne Dateien bei den Helfern nicht an', async () => {
    const repo = new ExternalJobsRepository()
    await expect(repo.create(auftrag('neu', { libraryId: 'fern-ko' }))).rejects.toThrow(/nicht bei den Helfern/)
    await expect(repo.findeAktive('fern-ko', 'doc-teppich')).rejects.toThrow(/Web-Instanz/)
    expect(aufrufe).toHaveLength(0)
  })
})
