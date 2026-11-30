/**
 * Welle K6, oeffentliche Sicht „Aufbewahren": Hinaus geht nur der Betrag
 * DIESER Library — kein Beleg, kein Belegname, keine Arbeit, kein Monatsbetrag
 * der Plattform, kein Anteil, keine Groesse, nichts von anderen Libraries. Und
 * der Jahresvergleich macht aus einem Monat nie zwoelf.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { monateBis } from '@/lib/belege/beleg-monate'
import { aufbewahrenOeffentlich, type AufbewahrenAntwort } from '@/lib/verbrauch/oeffentlich-aufbewahren'
import type { KostenAnzeige } from '@/lib/verbrauch/oeffentlich-format'
import { aufbewahrenAnzeige, balkenBreitenListe, etwaAnzeige, jahrVergleich } from '@/lib/verbrauch/oeffentlich-jahr'
import type { DatenhaltungAnteil } from '@/types/admin-datenhaltung'

const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn(), ctx: vi.fn(), belege: vi.fn(), koepfe: vi.fn(), zeilen: vi.fn(), fragen: vi.fn(), kurs: vi.fn(), monat: vi.fn() }))
vi.mock('@clerk/nextjs/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/chat/loader', () => ({ loadLibraryChatContext: h.ctx }))
vi.mock('@/lib/debug/logger', () => ({ FileLogger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/repositories/kostenbelege-repo', () => ({ listeBelegeImZeitraum: h.belege }))
vi.mock('@/lib/repositories/speicher-schnappschuss-repo', () => ({ leseSchnappschussKoepfe: h.koepfe, leseLibraryZeilen: h.zeilen }))
vi.mock('@/lib/db/queries-verbrauch', () => ({ listVerbrauchZeilen: h.fragen }))
vi.mock('@/lib/verbrauch/rechnen', async (original) => ({ ...(await original<typeof import('@/lib/verbrauch/rechnen')>()), usdEurKurs: h.kurs, aktuellerMonat: h.monat }))

import { GET } from '@/app/api/chat/[libraryId]/verbrauch/aufbewahren/route'

const ohne = (zustand: DatenhaltungAnteil['zustand']): DatenhaltungAnteil => ({ zustand, betragEur: null, anteil: null, belegtBytes: null, herkunft: null })
const verteilt = (betragEur: number): DatenhaltungAnteil => ({ zustand: 'verteilt', betragEur, anteil: 0.25, belegtBytes: 250, herkunft: 'verteilt' })
const MONATE = monateBis('2026-11', 12)
const FRAGEN: AufbewahrenAntwort['jahr']['fragen'] = { kostenEur: 4.2, kostenStatus: 'bekannt', abgeschnitten: false }

describe('aufbewahrenOeffentlich', () => {
  it('nennt den Betrag des laufenden Monats auf Cent und zaehlt im Jahr nur bekannte Monate', () => {
    const monate = MONATE.map((monat, i) => ({ monat, anteil: i >= 10 ? verteilt(3.456) : ohne(i === 9 ? 'kein_schnappschuss' : 'kein_beleg') }))
    expect(aufbewahrenOeffentlich({ monate, fragen: FRAGEN })).toEqual({
      monat: '2026-11', zustand: 'verteilt', betragEur: 3.46,
      jahr: { von: '2025-12', bis: '2026-11', aufbewahren: { monateBekannt: 2, betragEur: 6.91 }, fragen: FRAGEN },
    })
  })
  it('ohne Beleg oder Messung: der Zustand, kein Betrag — auch im Jahr null statt 0', () => {
    const a = aufbewahrenOeffentlich({ monate: MONATE.map((monat) => ({ monat, anteil: ohne('kein_beleg') })), fragen: FRAGEN })
    expect(a).toMatchObject({ zustand: 'kein_beleg', betragEur: null, jahr: { aufbewahren: { monateBekannt: 0, betragEur: null } } })
  })
  it('verlangt genau zwoelf Monate', () => {
    expect(() => aufbewahrenOeffentlich({ monate: [], fragen: FRAGEN })).toThrow(/12 Monate/)
  })
})

describe('Anzeige und Jahresvergleich', () => {
  const betrag = (eur: number): KostenAnzeige => ({ art: 'betrag', eur, stellen: eur >= 10 ? 0 : 2, mindestens: false })
  const jahr = (monateBekannt: number, betragEur: number | null, fragen = FRAGEN): AufbewahrenAntwort['jahr'] => ({ von: '2025-12', bis: '2026-11', aufbewahren: { monateBekannt, betragEur }, fragen })

  it('ein verteilter Betrag steht gerundet und immer mit ≈ da', () => {
    expect(etwaAnzeige(3.456)).toEqual({ art: 'betrag', eur: 3.46, stellen: 2, mindestens: false, etwa: true })
    expect(etwaAnzeige(41.6)).toEqual({ art: 'betrag', eur: 42, stellen: 0, mindestens: false, etwa: true })
    expect(etwaAnzeige(0.004).art).toBe('unterCent')
    expect(etwaAnzeige(0)).toMatchObject({ art: 'betrag', eur: 0 })
    expect(aufbewahrenAnzeige({ zustand: 'kein_beleg', betragEur: null })).toBeNull()
    expect(aufbewahrenAnzeige({ zustand: 'verteilt', betragEur: 3.46 })).toMatchObject({ eur: 3.46, etwa: true })
    expect(() => aufbewahrenAnzeige({ zustand: 'verteilt', betragEur: null })).toThrow(/ohne Betrag/)
  })

  it('vollstaendig nur mit Aufbauen, Fragen und ALLEN zwoelf Monaten Aufbewahren', () => {
    expect(jahrVergleich(betrag(40), jahr(12, 41.6))).toMatchObject({ vollstaendig: true, aufbewahren: { monate: 12, anzeige: { eur: 42, etwa: true } }, fragen: { eur: 4.2 } })
    // Ein Monat bekannt: der Betrag ist die Summe DIESES Monats — nicht mal zwoelf.
    const einer = jahrVergleich(betrag(40), jahr(1, 3.46))
    expect(einer.vollstaendig).toBe(false)
    expect(einer.aufbewahren).toEqual({ monate: 1, anzeige: { art: 'betrag', eur: 3.46, stellen: 2, mindestens: false, etwa: true } })
    expect(jahrVergleich(betrag(40), jahr(11, 38)).vollstaendig).toBe(false)
  })

  it('fehlt ein Teil, ist er null — und der Vergleich unvollstaendig', () => {
    expect(jahrVergleich(betrag(40), jahr(0, null))).toMatchObject({ vollstaendig: false, aufbewahren: null })
    expect(jahrVergleich({ art: 'leer', eur: null, stellen: 2, mindestens: false }, jahr(12, 40))).toMatchObject({ vollstaendig: false, aufbauen: null })
    expect(jahrVergleich(betrag(40), jahr(12, 40, { kostenEur: null, kostenStatus: 'unbekannt', abgeschnitten: false }))).toMatchObject({ vollstaendig: false, fragen: null })
    expect(jahrVergleich(betrag(40), jahr(12, 40, { kostenEur: null, kostenStatus: null, abgeschnitten: false })).fragen).toBeNull()
    // Abgeschnitten gelesene Fragen sind eine Untergrenze („mindestens"), kein fehlender Betrag.
    expect(jahrVergleich(betrag(40), jahr(12, 40, { kostenEur: 4.2, kostenStatus: 'bekannt', abgeschnitten: true })).fragen).toMatchObject({ mindestens: true })
  })

  it('Balken fuer drei Werte; fehlt einer, gibt es keine', () => {
    expect(balkenBreitenListe([40, 4, 0.1])).toEqual([100, 10, 2])
    expect(balkenBreitenListe([40, null, 10])).toBeNull()
    expect(balkenBreitenListe([0, 0, 0])).toBeNull()
    expect(balkenBreitenListe([])).toBeNull()
  })
})

describe('GET /api/chat/[libraryId]/verbrauch/aufbewahren', () => {
  const params = Promise.resolve({ libraryId: 'lib-1' })
  const anfrage = () => new NextRequest('http://localhost/api/chat/lib-1/verbrauch/aufbewahren')
  const library = (isPublic: boolean) => ({ library: { config: { publicPublishing: { isPublic } } } })
  const kopf = { _id: 'kopf:2026-11', art: 'kopf', monat: '2026-11', lauf: 'l1', genommenAm: '2026-11-03T04:00:00.000Z', ausloeser: 'automatisch', summe: { libraries: 1000, gemeinsam: 300, verwaist: 200, gesamt: 1500 }, libraries: 2, sammlungen: 9, fehler: [], mehrfachBeansprucht: [] }
  const zeile = { _id: 'l1:lib:lib-1', art: 'library', monat: '2026-11', lauf: 'l1', libraryId: 'lib-1', label: 'Geheimer Name', dokumente: 10, datenBytes: 900, speicherBytes: 200, indexBytes: 50, belegtBytes: 250, sammlungen: [{ name: 'doc_meta__lib-1' }] }
  const beleg = (ueber: Record<string, unknown>) => ({ id: 'b1', bezeichnung: 'Geheimer Anbieter', art: 'datenbank', von: '2026-11-01', bis: '2026-11-30', betragEur: 120, waehrung: 'EUR', verteilung: 'nach_platz', stunden: null, stundensatzEur: null, ...ueber })

  beforeEach(() => {
    vi.clearAllMocks()
    h.auth.mockResolvedValue({ userId: null })
    h.currentUser.mockResolvedValue(null)
    h.kurs.mockReturnValue(0.5)
    h.monat.mockReturnValue('2026-11')
    h.ctx.mockResolvedValue(library(true))
    h.belege.mockResolvedValue([beleg({}), beleg({ id: 'b2', bezeichnung: 'Geheime Betreuung', art: 'arbeit', verteilung: 'nur_intern', betragEur: 900, stunden: 15, stundensatzEur: 60 }), beleg({ id: 'b3', art: 'sprachmodelle', verteilung: 'nur_abgleich', betragEur: 77 })])
    h.koepfe.mockResolvedValue([kopf])
    h.zeilen.mockResolvedValue([zeile])
    h.fragen.mockResolvedValue({ zeilen: [{ createdAt: '2026-11-10T08:00:00.000Z', tokenUsage: { totalTokens: 100, cost: 0.4 } }], abgeschnitten: false })
  })

  it('404 bei unbekannter Library, 401 bei nicht oeffentlicher ohne Anmeldung — ohne etwas zu lesen', async () => {
    h.ctx.mockResolvedValue(null)
    expect((await GET(anfrage(), { params })).status).toBe(404)
    h.ctx.mockResolvedValue(library(false))
    expect((await GET(anfrage(), { params })).status).toBe(401)
    for (const lesen of [h.belege, h.koepfe, h.zeilen, h.fragen]) expect(lesen).not.toHaveBeenCalled()
    h.auth.mockResolvedValue({ userId: 'user-1' })
    expect((await GET(anfrage(), { params })).status).toBe(200)
  })

  it('liefert anonym nur Betraege dieser Library — bewusst genau diese Felder (Whitelist)', async () => {
    const res = await GET(anfrage(), { params })
    expect(res.status).toBe(200)
    const body = (await res.json()) as AufbewahrenAntwort
    expect(Object.keys(body).sort()).toEqual(['betragEur', 'jahr', 'monat', 'zustand'])
    expect(Object.keys(body.jahr).sort()).toEqual(['aufbewahren', 'bis', 'fragen', 'von'])
    expect(Object.keys(body.jahr.aufbewahren).sort()).toEqual(['betragEur', 'monateBekannt'])
    expect(Object.keys(body.jahr.fragen).sort()).toEqual(['abgeschnitten', 'kostenEur', 'kostenStatus'])
    // 120 € (nur der Beleg „nach belegtem Platz") × 250 / 1000 — Arbeit (900 €) und Sprachmodelle (77 €) gehen nicht ein.
    expect(body).toEqual({
      monat: '2026-11', zustand: 'verteilt', betragEur: 30,
      jahr: { von: '2025-12', bis: '2026-11', aufbewahren: { monateBekannt: 1, betragEur: 30 }, fragen: { kostenEur: 0.2, kostenStatus: 'bekannt', abgeschnitten: false } },
    })
    const roh = JSON.stringify(body)
    for (const verboten of ['Geheim', 'bezeichnung', 'arbeit', 'stunden', 'belegtBytes', 'anteil', 'summe', 'sammlungen', 'doc_meta', 'label', 'lauf', '120', '900', '1000', '0.25']) {
      expect(roh).not.toContain(verboten)
    }
    // Gelesen werden nur die Zeilen DIESER Library.
    expect(h.zeilen).toHaveBeenCalledWith('lib-1', [kopf])
    expect(h.belege).toHaveBeenCalledWith('2025-12-01', '2026-11-30')
    expect(h.fragen).toHaveBeenCalledWith({ libraryId: 'lib-1', von: new Date('2025-12-01T00:00:00.000Z'), bis: new Date('2026-12-01T00:00:00.000Z') })
  })

  it('ohne Beleg bzw. ohne Schnappschuss: Zustand statt Betrag', async () => {
    h.belege.mockResolvedValue([])
    expect(await (await GET(anfrage(), { params })).json()).toMatchObject({ zustand: 'kein_beleg', betragEur: null, jahr: { aufbewahren: { monateBekannt: 0, betragEur: null } } })
    h.belege.mockResolvedValue([beleg({})])
    h.koepfe.mockResolvedValue([])
    h.zeilen.mockResolvedValue([])
    expect(await (await GET(anfrage(), { params })).json()).toMatchObject({ zustand: 'kein_schnappschuss', betragEur: null })
    h.koepfe.mockResolvedValue([kopf])
    expect(await (await GET(anfrage(), { params })).json()).toMatchObject({ zustand: 'nicht_im_schnappschuss', betragEur: null })
  })

  it('500 mit Meldung, wenn das Lesen scheitert — kein leeres Ergebnis', async () => {
    h.belege.mockRejectedValue(new Error('Datenbank nicht erreichbar'))
    const res = await GET(anfrage(), { params })
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Datenbank nicht erreichbar' })
  })
})
