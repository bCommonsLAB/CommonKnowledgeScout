/**
 * Welle K6: Speicher-Schnappschuss — Dokumente eines Laufs, idempotentes
 * Schreiben je Monat, die Automatik im Takt des Workers und die Admin-Route.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface Doc { _id: string; art: string; monat: string; lauf: string; libraryId?: string; belegtBytes?: number }
type Wert = string | { $ne?: string; $in?: string[]; $lt?: string }
type Filter = Record<string, Wert>
const h = vi.hoisted(() => ({
  docs: [] as Doc[], schritte: [] as string[], kopfScheitert: false,
  /** Einmalige Einschuebe, um zwei Laeufe ineinander zu schachteln: laufen VOR dem genannten Schritt. */
  vor: {} as Partial<Record<'replaceOne' | 'findOne' | 'deleteMany', () => Promise<void>>>,
  auth: vi.fn(), currentUser: vi.fn(), getPreferredUserEmail: vi.fn(), leseSammlungen: vi.fn(), listeLibraryKennungen: vi.fn(), warn: vi.fn(), error: vi.fn(),
}))

const trifft = (wert: unknown, f: Wert): boolean =>
  typeof f === 'string'
    ? wert === f
    : (f.$ne === undefined || wert !== f.$ne) && (f.$in === undefined || f.$in.includes(String(wert))) && (f.$lt === undefined || (typeof wert === 'string' && wert < f.$lt))
const passt = (d: Doc, filter: Filter): boolean => Object.entries(filter).every(([k, f]) => trifft((d as unknown as Record<string, unknown>)[k], f))
const doppelt = () => Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
async function einschub(schritt: 'replaceOne' | 'findOne' | 'deleteMany'): Promise<void> {
  const arbeit = h.vor[schritt]
  if (!arbeit) return
  delete h.vor[schritt]
  await arbeit()
}

vi.mock('@/lib/mongodb-service', () => ({
  getCollection: async () => ({
    createIndex: async () => 'ok',
    insertMany: async (neu: Doc[]) => { h.schritte.push('insertMany'); h.docs.push(...neu) },
    // Wie MongoDB: trifft der Filter kein Dokument, fuegt der Upsert ein — und scheitert, wenn die Kennung schon vergeben ist.
    replaceOne: async (filter: Filter, doc: Doc) => {
      await einschub('replaceOne')
      h.schritte.push('replaceOne')
      if (h.kopfScheitert) throw new Error('Verbindung weg')
      const treffer = h.docs.findIndex((d) => passt(d, filter))
      if (treffer >= 0) { h.docs[treffer] = doc; return }
      if (h.docs.some((d) => d._id === doc._id)) throw doppelt()
      h.docs.push(doc)
    },
    deleteMany: async (filter: Filter) => { await einschub('deleteMany'); h.schritte.push('deleteMany'); h.docs = h.docs.filter((d) => !passt(d, filter)) },
    findOne: async (filter: Filter) => { await einschub('findOne'); return h.docs.find((d) => passt(d, filter)) ?? null },
    find: (filter: Filter) => ({ toArray: async () => h.docs.filter((d) => passt(d, filter)) }),
  }),
}))
vi.mock('@clerk/nextjs/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/auth/user-email', async (importActual) => ({ ...(await importActual<typeof import('@/lib/auth/user-email')>()), getPreferredUserEmail: h.getPreferredUserEmail }))
vi.mock('@/lib/debug/logger', () => ({ FileLogger: { error: h.error, warn: h.warn, info: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/speicher/sammlungen-lesen', () => ({ leseSammlungen: h.leseSammlungen }))
vi.mock('@/lib/admin/alle-libraries', () => ({ listeLibraryKennungen: h.listeLibraryKennungen }))

import { POST } from '@/app/api/admin/speicher/schnappschuss/route'
import { leseGroessen, leseSchnappschuss, leseSchnappschussKopf, leseSchnappschussKoepfe } from '@/lib/repositories/speicher-schnappschuss-repo'
import { automatikAn, automatikZuruecksetzen, MAX_VERSUCHE, PRUEF_ABSTAND_MS, schnappschussBeiBedarf } from '@/lib/speicher/schnappschuss-automatik'
import { nimmSchnappschuss, schnappschussDokumente } from '@/lib/speicher/schnappschuss-nehmen'
import { speicherZuordnen, type SammlungStat } from '@/lib/speicher/zuordnen'

const s = (name: string, speicherBytes: number, indexBytes = 0): SammlungStat => ({ name, dokumente: 1, datenBytes: speicherBytes * 3, speicherBytes, indexBytes })
const SAMMLUNGEN = [s('doc_meta__lib-a', 600, 100), s('shadow_twins__lib-a', 50), s('doc_meta__lib-b', 250), s('queries', 300), s('shadow_twins__geloescht', 200)]
const LIBRARIES = [{ libraryId: 'lib-a', label: 'Beispiel A', vektorSammlung: 'doc_meta__lib-a' }, { libraryId: 'lib-b', label: null, vektorSammlung: 'doc_meta__lib-b' }]
const NOV = new Date('2026-11-03T04:00:00.000Z')
const ADMIN = 'admin@example.org'

const SPAETER = new Date('2026-11-20T04:00:00.000Z')
const KAPUTT = { sammlungen: SAMMLUNGEN, fehler: [{ name: 'kaputt', grund: 'nicht lesbar' }] }
const kopf = () => h.docs.find((d) => d.art === 'kopf')
/** Zeilen (ohne Kopf), die zum Lauf im Kopf gehoeren — ein ganzer Schnappschuss hat zwei Libraries und „gemeinsam". */
const gueltigeZeilen = () => h.docs.filter((d) => d.art !== 'kopf' && d.lauf === kopf()?.lauf)

beforeEach(() => {
  vi.clearAllMocks()
  h.docs = []
  h.schritte = []
  h.kopfScheitert = false
  h.vor = {}
  h.leseSammlungen.mockResolvedValue({ sammlungen: SAMMLUNGEN, fehler: [] })
  h.listeLibraryKennungen.mockResolvedValue(LIBRARIES)
  automatikZuruecksetzen()
  vi.stubEnv('KS_ADMIN_EMAIL', ADMIN)
})
afterEach(() => vi.unstubAllEnvs())

describe('schnappschussDokumente', () => {
  const u = () => speicherZuordnen(SAMMLUNGEN, LIBRARIES.map((l) => ({ id: l.libraryId, label: l.label, vektorSammlung: l.vektorSammlung })))
  const lauf = { monat: '2026-11', lauf: 'l1', genommenAm: NOV.toISOString(), ausloeser: 'admin' as const, versuche: 2 }

  it('bildet einen Kopf, je Library eine Zeile und eine Zeile „gemeinsam und verwaist" — ohne Personen', () => {
    const { kopf: k, zeilen } = schnappschussDokumente(u(), [], lauf)
    expect(k).toMatchObject({ _id: 'kopf:2026-11', art: 'kopf', lauf: 'l1', ausloeser: 'admin', libraries: 2, sammlungen: 5, summe: { libraries: 1000, gemeinsam: 300, verwaist: 200, gesamt: 1500 }, fehler: [], unvollstaendig: false, versuche: 2 })
    expect(zeilen.map((z) => z._id)).toEqual(['l1:lib:lib-a', 'l1:lib:lib-b', 'l1:gemeinsam'])
    expect(zeilen[0]).toMatchObject({ art: 'library', libraryId: 'lib-a', label: 'Beispiel A', belegtBytes: 750, indexBytes: 100, speicherBytes: 650 })
    expect(zeilen[2]).toMatchObject({ art: 'gemeinsam', gemeinsamBytes: 300, verwaistBytes: 200, belegtBytes: 500 })
    expect(JSON.stringify([k, zeilen])).not.toMatch(/@|email/i)
  })
  it('nicht gelesene Sammlungen machen den Schnappschuss unvollstaendig', () => {
    expect(schnappschussDokumente(u(), KAPUTT.fehler, lauf).kopf).toMatchObject({ unvollstaendig: true, fehler: KAPUTT.fehler })
  })
})

describe('nimmSchnappschuss und Repository', () => {
  it('schreibt erst die Zeilen, dann den Kopf; lesen liefert den Monat', async () => {
    const e = await nimmSchnappschuss({ ausloeser: 'admin', jetzt: NOV })
    expect(e.status).toBe('geschrieben')
    expect(h.schritte.slice(0, 2)).toEqual(['insertMany', 'replaceOne'])
    const gelesen = await leseSchnappschuss('2026-11')
    expect(gelesen?.kopf.monat).toBe('2026-11')
    expect(gelesen?.libraries.map((l) => [l.libraryId, l.belegtBytes])).toEqual([['lib-a', 750], ['lib-b', 250]])
    expect(gelesen?.gemeinsam.belegtBytes).toBe(500)
    expect(await leseSchnappschuss('2026-10')).toBeNull()
    expect(await leseSchnappschussKopf('2026-12')).toBeNull()
  })

  it('ein juengerer Lauf ersetzt den aelteren; dessen Zeilen sind weg', async () => {
    const erster = await nimmSchnappschuss({ ausloeser: 'automatisch', jetzt: NOV })
    const zweiter = await nimmSchnappschuss({ ausloeser: 'admin', jetzt: SPAETER })
    expect(zweiter.status).toBe('geschrieben')
    expect(kopf()?.lauf).toBe(zweiter.kopf.lauf)
    expect(h.docs.some((d) => d.lauf === erster.kopf.lauf)).toBe(false)
    expect(gueltigeZeilen()).toHaveLength(3)
  })

  it('ein aelterer Lauf verliert gegen den Kopf eines juengeren und raeumt nur seine eigenen Zeilen weg', async () => {
    const juenger = await nimmSchnappschuss({ ausloeser: 'admin', jetzt: SPAETER })
    const aelter = await nimmSchnappschuss({ ausloeser: 'automatisch', jetzt: NOV })
    expect(aelter.status).toBe('vorhanden')
    expect(kopf()?.lauf).toBe(juenger.kopf.lauf)
    expect(h.docs).toHaveLength(4)
    expect(gueltigeZeilen()).toHaveLength(3)
  })

  // Zwei Laeufe zugleich (zwei Klicks, oder ein Klick waehrend des automatischen Laufs): Frueher loeschte
  // jeder alle Zeilen, deren Lauf nicht SEINER war — am Ende stand ein Kopf ohne Zeilen, dauerhaft.
  for (const schritt of ['replaceOne', 'findOne', 'deleteMany'] as const) {
    it(`zwei Laeufe zugleich: der juengere schiebt sich vor „${schritt}" des aelteren — der Kopf behaelt seine Zeilen`, async () => {
      h.vor[schritt] = async () => { await nimmSchnappschuss({ ausloeser: 'admin', jetzt: SPAETER }) }
      await nimmSchnappschuss({ ausloeser: 'admin', jetzt: NOV })
      expect(kopf()?.lauf.startsWith(SPAETER.toISOString())).toBe(true)
      expect(gueltigeZeilen()).toHaveLength(3)
      expect((await leseSchnappschuss('2026-11'))?.libraries).toHaveLength(2)
    })
    it(`zwei Laeufe zugleich: der aeltere schiebt sich vor „${schritt}" des juengeren — der Kopf behaelt seine Zeilen`, async () => {
      h.vor[schritt] = async () => { await nimmSchnappschuss({ ausloeser: 'automatisch', jetzt: NOV }) }
      await nimmSchnappschuss({ ausloeser: 'admin', jetzt: SPAETER })
      expect(kopf()?.lauf.startsWith(SPAETER.toISOString())).toBe(true)
      expect(gueltigeZeilen()).toHaveLength(3)
      expect((await leseSchnappschuss('2026-11'))?.libraries).toHaveLength(2)
    })
  }

  it('scheitert der Kopf, bleiben keine Zeilen ohne Kopf zurueck', async () => {
    h.kopfScheitert = true
    await expect(nimmSchnappschuss({ ausloeser: 'admin', jetzt: NOV })).rejects.toThrow('Verbindung weg')
    expect(h.docs).toHaveLength(0)
  })

  it('ein Kopf ohne Zeilen ist kein Schnappschuss — fuer keinen Leser', async () => {
    await nimmSchnappschuss({ ausloeser: 'admin', jetzt: NOV })
    h.docs = h.docs.filter((d) => d.art === 'kopf')
    expect(await leseSchnappschuss('2026-11')).toBeNull()
    expect(await leseSchnappschussKopf('2026-11')).toBeNull()
    expect(await leseSchnappschussKoepfe(['2026-10', '2026-11'])).toEqual([])
    expect(h.warn).toHaveBeenCalledWith('speicher-schnappschuss', expect.stringContaining('Kopf ohne Zeilen'), { monate: ['2026-11'] })
  })

  it('liest fuer das Jahr die Koepfe und je Lauf nur Kennung und Groesse der Libraries aus gueltigen Laeufen', async () => {
    await nimmSchnappschuss({ ausloeser: 'admin', jetzt: NOV })
    h.docs.push({ _id: 'alt:lib:lib-a', art: 'library', monat: '2026-11', lauf: 'alt', libraryId: 'lib-a', belegtBytes: 999 })
    const koepfe = await leseSchnappschussKoepfe(['2026-10', '2026-11'])
    expect(koepfe.map((k) => k.monat)).toEqual(['2026-11'])
    const groessen = await leseGroessen(koepfe)
    expect([...groessen.keys()]).toEqual([koepfe[0].lauf])
    expect(groessen.get(koepfe[0].lauf)).toEqual([{ libraryId: 'lib-a', belegtBytes: 750 }, { libraryId: 'lib-b', belegtBytes: 250 }])
    expect((await leseGroessen([])).size).toBe(0)
  })
})

describe('schnappschussBeiBedarf', () => {
  const stunde = (n: number) => new Date(NOV.getTime() + n * PRUEF_ABSTAND_MS)

  it('nimmt im ersten Takt eines Monats ohne Schnappschuss einen und ist danach gedrosselt', async () => {
    expect(await schnappschussBeiBedarf(NOV)).toBe('genommen')
    expect(await schnappschussBeiBedarf(new Date(NOV.getTime() + 2000))).toBe('gedrosselt')
    expect(await schnappschussBeiBedarf(stunde(1))).toBe('vorhanden')
    expect(h.leseSammlungen).toHaveBeenCalledTimes(1)
    // Neuer Monat: wieder einer — der November bleibt, wie er war.
    expect(await schnappschussBeiBedarf(new Date('2026-12-01T00:00:05.000Z'))).toBe('genommen')
    expect(h.docs.filter((d) => d.art === 'kopf').map((d) => d.monat).sort()).toEqual(['2026-11', '2026-12'])
  })

  it('repariert einen Monat, dessen Kopf keine Zeilen hat', async () => {
    await nimmSchnappschuss({ ausloeser: 'admin', jetzt: NOV })
    h.docs = h.docs.filter((d) => d.art === 'kopf')
    expect(await schnappschussBeiBedarf(stunde(1))).toBe('genommen')
    expect(gueltigeZeilen()).toHaveLength(3)
    expect(await leseSchnappschuss('2026-11')).not.toBeNull()
  })

  it('unvollstaendig: versucht es bei der naechsten Pruefung wieder und uebernimmt den vollstaendigen', async () => {
    h.leseSammlungen.mockResolvedValueOnce(KAPUTT)
    expect(await schnappschussBeiBedarf(NOV)).toBe('unvollstaendig')
    expect(kopf()).toMatchObject({ unvollstaendig: true, versuche: 1 })
    expect(await schnappschussBeiBedarf(stunde(1))).toBe('genommen')
    expect(kopf()).toMatchObject({ unvollstaendig: false, versuche: 2 })
    expect(gueltigeZeilen()).toHaveLength(3)
    expect(await schnappschussBeiBedarf(stunde(2))).toBe('vorhanden')
  })

  it('unvollstaendig bleibt nicht endlos still: nach der Obergrenze bleibt der letzte stehen, laut gemeldet', async () => {
    h.leseSammlungen.mockResolvedValue(KAPUTT)
    expect(await schnappschussBeiBedarf(NOV)).toBe('unvollstaendig')
    expect(await schnappschussBeiBedarf(stunde(1))).toBe('unvollstaendig')
    expect(h.error).not.toHaveBeenCalled()
    expect(await schnappschussBeiBedarf(stunde(2))).toBe('aufgegeben')
    expect(h.error).toHaveBeenCalledWith('speicher-schnappschuss', expect.stringContaining('UNVOLLSTAENDIG'), expect.objectContaining({ versuch: MAX_VERSUCHE, nichtGelesen: ['kaputt'] }))
    // Danach wird nicht mehr gemessen; der letzte Schnappschuss steht, mit seinen Zeilen und den Namen der Sammlungen.
    expect(await schnappschussBeiBedarf(stunde(3))).toBe('aufgegeben')
    expect(h.leseSammlungen).toHaveBeenCalledTimes(MAX_VERSUCHE)
    expect(kopf()).toMatchObject({ unvollstaendig: true, versuche: MAX_VERSUCHE })
    expect(gueltigeZeilen()).toHaveLength(3)
    // Der Admin kann jederzeit neu nehmen — das zaehlt nicht gegen die Obergrenze.
    h.leseSammlungen.mockResolvedValue({ sammlungen: SAMMLUNGEN, fehler: [] })
    expect((await nimmSchnappschuss({ ausloeser: 'admin', jetzt: stunde(4) })).kopf.unvollstaendig).toBe(false)
    expect(await schnappschussBeiBedarf(stunde(5))).toBe('vorhanden')
  })

  it('wirft nie: ein Fehler steht als Status da, die naechste Pruefung versucht es wieder', async () => {
    h.leseSammlungen.mockRejectedValueOnce(new Error('Datenbank nicht erreichbar'))
    expect(await schnappschussBeiBedarf(NOV)).toBe('fehler')
    expect(h.docs).toHaveLength(0)
    expect(await schnappschussBeiBedarf(stunde(1))).toBe('genommen')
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

  it('misst für den laufenden Monat, ersetzt einen vorhandenen und nennt nicht gelesene Sammlungen als unvollständig', async () => {
    login(ADMIN)
    const erste = await (await POST()).json()
    h.leseSammlungen.mockResolvedValue(KAPUTT)
    await new Promise((weiter) => setTimeout(weiter, 5))
    const zweite = await (await POST()).json()
    expect(Object.keys(zweite).sort()).toEqual(['ausloeser', 'fehler', 'genommenAm', 'libraries', 'mehrfachBeansprucht', 'monat', 'sammlungen', 'status', 'summe', 'unvollstaendig'])
    expect(erste).toMatchObject({ status: 'geschrieben', unvollstaendig: false, fehler: [] })
    expect(zweite).toMatchObject({ status: 'geschrieben', ausloeser: 'admin', libraries: 2, summe: { libraries: 1000, gesamt: 1500 }, unvollstaendig: true, fehler: [{ name: 'kaputt', grund: 'nicht lesbar' }] })
    expect(erste.monat).toMatch(/^\d{4}-\d{2}$/)
    expect(h.docs.filter((d) => d.art === 'kopf')).toHaveLength(1)
    expect(gueltigeZeilen()).toHaveLength(3)
  })
})
