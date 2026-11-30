/**
 * Welle K6: Speicher-Schnappschuss — Dokumente eines Laufs, idempotentes
 * Schreiben je Monat, die Automatik im Takt des Workers und die Admin-Route.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface Doc { _id: string; art: string; monat: string; lauf: string; libraryId?: string }
type Wert = string | { $ne?: string; $in?: string[] }
const h = vi.hoisted(() => ({
  docs: [] as Doc[], schritte: [] as string[], kopfScheitert: false,
  auth: vi.fn(), currentUser: vi.fn(), getPreferredUserEmail: vi.fn(), leseSammlungen: vi.fn(), listeLibraryKennungen: vi.fn(),
}))

const trifft = (wert: unknown, f: Wert): boolean => (typeof f === 'string' ? wert === f : (f.$ne === undefined || wert !== f.$ne) && (f.$in === undefined || f.$in.includes(String(wert))))
const passt = (d: Doc, filter: Record<string, Wert>): boolean => Object.entries(filter).every(([k, f]) => trifft((d as unknown as Record<string, unknown>)[k], f))
const doppelt = () => Object.assign(new Error('E11000 duplicate key'), { code: 11000 })

vi.mock('@/lib/mongodb-service', () => ({
  getCollection: async () => ({
    createIndex: async () => 'ok',
    insertMany: async (neu: Doc[]) => { h.schritte.push('insertMany'); h.docs.push(...neu) },
    insertOne: async (doc: Doc) => {
      h.schritte.push('insertOne')
      if (h.kopfScheitert) throw new Error('Verbindung weg')
      if (h.docs.some((d) => d._id === doc._id)) throw doppelt()
      h.docs.push(doc)
    },
    replaceOne: async (filter: Record<string, Wert>, doc: Doc) => { h.schritte.push('replaceOne'); h.docs = [...h.docs.filter((d) => !passt(d, filter)), doc] },
    deleteMany: async (filter: Record<string, Wert>) => { h.schritte.push('deleteMany'); h.docs = h.docs.filter((d) => !passt(d, filter)) },
    findOne: async (filter: Record<string, Wert>) => h.docs.find((d) => passt(d, filter)) ?? null,
    find: (filter: Record<string, Wert>) => ({ toArray: async () => h.docs.filter((d) => passt(d, filter)) }),
  }),
}))
vi.mock('@clerk/nextjs/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/auth/user-email', async (importActual) => ({ ...(await importActual<typeof import('@/lib/auth/user-email')>()), getPreferredUserEmail: h.getPreferredUserEmail }))
vi.mock('@/lib/debug/logger', () => ({ FileLogger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/speicher/sammlungen-lesen', () => ({ leseSammlungen: h.leseSammlungen }))
vi.mock('@/lib/admin/alle-libraries', () => ({ listeLibraryKennungen: h.listeLibraryKennungen }))

import { POST } from '@/app/api/admin/speicher/schnappschuss/route'
import { leseLibraryZeilen, leseSchnappschuss, leseSchnappschussKopf, leseSchnappschussKoepfe } from '@/lib/repositories/speicher-schnappschuss-repo'
import { automatikAn, automatikZuruecksetzen, PRUEF_ABSTAND_MS, schnappschussBeiBedarf } from '@/lib/speicher/schnappschuss-automatik'
import { nimmSchnappschuss, schnappschussDokumente } from '@/lib/speicher/schnappschuss-nehmen'
import { speicherZuordnen, type SammlungStat } from '@/lib/speicher/zuordnen'

const s = (name: string, speicherBytes: number, indexBytes = 0): SammlungStat => ({ name, dokumente: 1, datenBytes: speicherBytes * 3, speicherBytes, indexBytes })
const SAMMLUNGEN = [s('doc_meta__lib-a', 600, 100), s('shadow_twins__lib-a', 50), s('doc_meta__lib-b', 250), s('queries', 300), s('shadow_twins__geloescht', 200)]
const LIBRARIES = [{ libraryId: 'lib-a', label: 'Beispiel A', vektorSammlung: 'doc_meta__lib-a' }, { libraryId: 'lib-b', label: null, vektorSammlung: 'doc_meta__lib-b' }]
const NOV = new Date('2026-11-03T04:00:00.000Z')
const ADMIN = 'admin@example.org'

beforeEach(() => {
  vi.clearAllMocks()
  h.docs = []
  h.schritte = []
  h.kopfScheitert = false
  h.leseSammlungen.mockResolvedValue({ sammlungen: SAMMLUNGEN, fehler: [{ name: 'kaputt', grund: 'nicht lesbar' }] })
  h.listeLibraryKennungen.mockResolvedValue(LIBRARIES)
  automatikZuruecksetzen()
  vi.stubEnv('KS_ADMIN_EMAIL', ADMIN)
})
afterEach(() => vi.unstubAllEnvs())

describe('schnappschussDokumente', () => {
  it('bildet einen Kopf, je Library eine Zeile und eine Zeile „gemeinsam und verwaist" — ohne Personen', () => {
    const u = speicherZuordnen(SAMMLUNGEN, LIBRARIES.map((l) => ({ id: l.libraryId, label: l.label, vektorSammlung: l.vektorSammlung })))
    const { kopf, zeilen } = schnappschussDokumente(u, [{ name: 'kaputt', grund: 'nicht lesbar' }], { monat: '2026-11', lauf: 'l1', genommenAm: NOV.toISOString(), ausloeser: 'admin' })
    expect(kopf).toMatchObject({ _id: 'kopf:2026-11', art: 'kopf', lauf: 'l1', ausloeser: 'admin', libraries: 2, sammlungen: 5, summe: { libraries: 1000, gemeinsam: 300, verwaist: 200, gesamt: 1500 }, fehler: [{ name: 'kaputt', grund: 'nicht lesbar' }] })
    expect(zeilen.map((z) => z._id)).toEqual(['l1:lib:lib-a', 'l1:lib:lib-b', 'l1:gemeinsam'])
    expect(zeilen[0]).toMatchObject({ art: 'library', libraryId: 'lib-a', label: 'Beispiel A', belegtBytes: 750, indexBytes: 100, speicherBytes: 650 })
    expect(zeilen[2]).toMatchObject({ art: 'gemeinsam', gemeinsamBytes: 300, verwaistBytes: 200, belegtBytes: 500 })
    expect(JSON.stringify([kopf, zeilen])).not.toMatch(/@|email/i)
  })
})

describe('nimmSchnappschuss und Repository', () => {
  it('schreibt erst die Zeilen, dann den Kopf; lesen liefert den Monat', async () => {
    const e = await nimmSchnappschuss({ ausloeser: 'admin', ersetzen: false, jetzt: NOV })
    expect(e.status).toBe('geschrieben')
    expect(h.schritte.slice(0, 2)).toEqual(['insertMany', 'insertOne'])
    const gelesen = await leseSchnappschuss('2026-11')
    expect(gelesen?.kopf.monat).toBe('2026-11')
    expect(gelesen?.libraries.map((l) => [l.libraryId, l.belegtBytes])).toEqual([['lib-a', 750], ['lib-b', 250]])
    expect(gelesen?.gemeinsam?.belegtBytes).toBe(500)
    expect(await leseSchnappschuss('2026-10')).toBeNull()
    expect(await leseSchnappschussKopf('2026-12')).toBeNull()
  })

  it('ohne ersetzen bleibt der vorhandene Schnappschuss stehen und der zweite Lauf raeumt seine Zeilen weg', async () => {
    const erster = await nimmSchnappschuss({ ausloeser: 'automatisch', ersetzen: false, jetzt: NOV })
    const zweiter = await nimmSchnappschuss({ ausloeser: 'automatisch', ersetzen: false, jetzt: new Date('2026-11-20T04:00:00.000Z') })
    expect(zweiter.status).toBe('vorhanden')
    expect((await leseSchnappschussKopf('2026-11'))?.lauf).toBe(erster.kopf.lauf)
    expect(h.docs.every((d) => d.lauf === erster.kopf.lauf)).toBe(true)
    expect(h.docs).toHaveLength(4)
  })

  it('mit ersetzen gilt der neue Lauf; Zeilen des alten sind weg', async () => {
    const erster = await nimmSchnappschuss({ ausloeser: 'automatisch', ersetzen: false, jetzt: NOV })
    const zweiter = await nimmSchnappschuss({ ausloeser: 'admin', ersetzen: true, jetzt: new Date('2026-11-20T04:00:00.000Z') })
    expect(zweiter.status).toBe('geschrieben')
    expect(zweiter.kopf.lauf).not.toBe(erster.kopf.lauf)
    expect(h.docs.filter((d) => d.art === 'kopf')).toHaveLength(1)
    expect(h.docs.every((d) => d.lauf === zweiter.kopf.lauf)).toBe(true)
  })

  it('scheitert der Kopf, bleiben keine Zeilen ohne Kopf zurueck', async () => {
    h.kopfScheitert = true
    await expect(nimmSchnappschuss({ ausloeser: 'admin', ersetzen: false, jetzt: NOV })).rejects.toThrow('Verbindung weg')
    expect(h.docs).toHaveLength(0)
  })

  it('liest fuer das Jahr nur Koepfe und die Zeilen EINER Library aus gueltigen Laeufen', async () => {
    await nimmSchnappschuss({ ausloeser: 'admin', ersetzen: false, jetzt: NOV })
    h.docs.push({ _id: 'alt:lib:lib-a', art: 'library', monat: '2026-11', lauf: 'alt', libraryId: 'lib-a' })
    const koepfe = await leseSchnappschussKoepfe(['2026-10', '2026-11'])
    expect(koepfe.map((k) => k.monat)).toEqual(['2026-11'])
    const zeilen = await leseLibraryZeilen('lib-a', koepfe)
    expect(zeilen.map((z) => z.libraryId)).toEqual(['lib-a'])
    expect(zeilen[0].lauf).toBe(koepfe[0].lauf)
    expect(await leseLibraryZeilen('lib-a', [])).toEqual([])
  })
})

describe('schnappschussBeiBedarf', () => {
  it('nimmt im ersten Takt eines Monats ohne Schnappschuss einen und ist danach gedrosselt', async () => {
    expect(await schnappschussBeiBedarf(NOV)).toBe('genommen')
    expect(await schnappschussBeiBedarf(new Date(NOV.getTime() + 2000))).toBe('gedrosselt')
    expect(await schnappschussBeiBedarf(new Date(NOV.getTime() + PRUEF_ABSTAND_MS))).toBe('vorhanden')
    expect(h.leseSammlungen).toHaveBeenCalledTimes(1)
    // Neuer Monat: wieder einer — der November bleibt, wie er war.
    expect(await schnappschussBeiBedarf(new Date('2026-12-01T00:00:05.000Z'))).toBe('genommen')
    expect(h.docs.filter((d) => d.art === 'kopf').map((d) => d.monat).sort()).toEqual(['2026-11', '2026-12'])
  })

  it('wirft nie: ein Fehler steht als Status da, die naechste Pruefung versucht es wieder', async () => {
    h.leseSammlungen.mockRejectedValueOnce(new Error('Datenbank nicht erreichbar'))
    expect(await schnappschussBeiBedarf(NOV)).toBe('fehler')
    expect(h.docs).toHaveLength(0)
    expect(await schnappschussBeiBedarf(new Date(NOV.getTime() + PRUEF_ABSTAND_MS))).toBe('genommen')
  })

  it('laesst sich abschalten; ein unlesbarer Schalter ist ein Fehler, kein stilles „an"', async () => {
    vi.stubEnv('SPEICHER_SCHNAPPSCHUSS_AUTO', 'false')
    expect(await schnappschussBeiBedarf(NOV)).toBe('abgeschaltet')
    expect(h.leseSammlungen).not.toHaveBeenCalled()
    expect(automatikAn('')).toBe(true)
    expect(automatikAn('TRUE')).toBe(true)
    expect(() => automatikAn('vielleicht')).toThrow(/SPEICHER_SCHNAPPSCHUSS_AUTO/)
  })
})

describe('POST /api/admin/speicher/schnappschuss', () => {
  const login = (email: string) => { h.auth.mockResolvedValue({ userId: 'u1' }); h.currentUser.mockResolvedValue({}); h.getPreferredUserEmail.mockReturnValue(email) }

  it('antwortet 401 ohne Anmeldung und 403 für Nicht-Admins, ohne zu messen', async () => {
    h.auth.mockResolvedValue({ userId: null })
    expect((await POST()).status).toBe(401)
    login('jemand@example.org')
    expect((await POST()).status).toBe(403)
    expect(h.leseSammlungen).not.toHaveBeenCalled()
    expect(h.docs).toHaveLength(0)
  })

  it('misst für den laufenden Monat, ersetzt einen vorhandenen und nennt nicht gelesene Sammlungen', async () => {
    login(ADMIN)
    const erste = await (await POST()).json()
    const zweite = await (await POST()).json()
    expect(Object.keys(zweite).sort()).toEqual(['ausloeser', 'fehler', 'genommenAm', 'libraries', 'mehrfachBeansprucht', 'monat', 'sammlungen', 'summe'])
    expect(zweite).toMatchObject({ ausloeser: 'admin', libraries: 2, summe: { libraries: 1000, gesamt: 1500 }, fehler: [{ name: 'kaputt', grund: 'nicht lesbar' }] })
    expect(erste.monat).toMatch(/^\d{4}-\d{2}$/)
    expect(h.docs.filter((d) => d.art === 'kopf')).toHaveLength(1)
  })
})
