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

const h = vi.hoisted(() => ({ logFehler: vi.fn(), auth: vi.fn(), currentUser: vi.fn(), ctx: vi.fn(), belege: vi.fn(), koepfe: vi.fn(), groessen: vi.fn(), fragen: vi.fn(), kurs: vi.fn(), monat: vi.fn() }))
vi.mock('@clerk/nextjs/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/chat/loader', () => ({ loadLibraryChatContext: h.ctx }))
vi.mock('@/lib/debug/logger', () => ({ FileLogger: { error: h.logFehler, warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/repositories/kostenbelege-repo', () => ({ listeBelegeImZeitraum: h.belege }))
vi.mock('@/lib/repositories/speicher-schnappschuss-repo', () => ({ leseSchnappschussKoepfe: h.koepfe, leseGroessen: h.groessen }))
vi.mock('@/lib/db/queries-verbrauch', () => ({ listVerbrauchZeilen: h.fragen }))
vi.mock('@/lib/verbrauch/rechnen', async (original) => ({ ...(await original<typeof import('@/lib/verbrauch/rechnen')>()), usdEurKurs: h.kurs, aktuellerMonat: h.monat }))

import { GET } from '@/app/api/chat/[libraryId]/verbrauch/aufbewahren/route'

const ohne = (zustand: DatenhaltungAnteil['zustand']): DatenhaltungAnteil => ({ zustand, betragEur: null, anteil: null, belegtBytes: null, herkunft: null })
const verteilt = (betragEur: number): DatenhaltungAnteil => ({ zustand: 'verteilt', betragEur, anteil: 0.25, belegtBytes: 250, herkunft: 'verteilt' })
const MONATE = monateBis('2026-11', 12)
const cent = (eur: number | null): number => Math.round((eur ?? 0) * 100)
const FRAGEN: AufbewahrenAntwort['jahr']['fragen'] = { kostenEur: 4.2, kostenStatus: 'bekannt', abgeschnitten: false }

describe('aufbewahrenOeffentlich', () => {
  it('nennt den Betrag des laufenden Monats auf Cent und zaehlt im Jahr nur bekannte Monate', () => {
    const monate = MONATE.map((monat, i) => ({ monat, anteil: i >= 10 ? verteilt(3.456) : ohne(i === 9 ? 'kein_schnappschuss' : 'kein_beleg') }))
    expect(aufbewahrenOeffentlich({ monate, fragen: FRAGEN })).toEqual({
      monat: '2026-11', zustand: 'verteilt', betragEur: 3.46,
      jahr: { von: '2025-12', bis: '2026-11', aufbewahren: { monateBekannt: 2, betragEur: 6.91 }, fragen: FRAGEN },
    })
  })
  it('die Jahressumme ist genau die Summe der Monatsbetraege (Cent)', () => {
    const betraege = [0.01, 3.33, 3.34, 12.49, 0.1, 7.07, 3.33, 3.33, 3.34, 9.99, 1.01, 2.02]
    const a = aufbewahrenOeffentlich({ monate: MONATE.map((monat, i) => ({ monat, anteil: verteilt(betraege[i]) })), fragen: FRAGEN })
    expect(cent(a.jahr.aufbewahren.betragEur)).toBe(betraege.reduce((s, x) => s + cent(x), 0))
    expect(a.betragEur).toBe(2.02)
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
  const library = (isPublic: boolean, id = 'lib-1') => ({ library: { id, config: { publicPublishing: { isPublic } } } })
  const kopf = { _id: 'kopf:2026-11', art: 'kopf', monat: '2026-11', lauf: 'l1', genommenAm: '2026-11-03T04:00:00.000Z', ausloeser: 'automatisch', summe: { libraries: 1000, gemeinsam: 300, verwaist: 200, gesamt: 1500 }, libraries: 2, sammlungen: 9, fehler: [], unvollstaendig: false, versuche: 1, mehrfachBeansprucht: [] }
  const groessen = (eigene: Array<{ libraryId: string; belegtBytes: number }>) => new Map([['l1', [...eigene, { libraryId: 'lib-fremd', belegtBytes: 750 }]]])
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
    h.groessen.mockResolvedValue(groessen([{ libraryId: 'lib-1', belegtBytes: 250 }]))
    h.fragen.mockResolvedValue({ zeilen: [{ createdAt: '2026-11-10T08:00:00.000Z', tokenUsage: { totalTokens: 100, cost: 0.4 } }], abgeschnitten: false })
  })

  it('404 bei unbekannter Library, 401 bei nicht oeffentlicher ohne Anmeldung — ohne etwas zu lesen', async () => {
    h.ctx.mockResolvedValue(null)
    expect((await GET(anfrage(), { params })).status).toBe(404)
    h.ctx.mockResolvedValue(library(false))
    expect((await GET(anfrage(), { params })).status).toBe(401)
    for (const lesen of [h.belege, h.koepfe, h.groessen, h.fragen]) expect(lesen).not.toHaveBeenCalled()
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
    for (const verboten of ['Geheim', 'fremd', 'bezeichnung', 'arbeit', 'stunden', 'belegtBytes', 'anteil', 'summe', 'sammlungen', 'label', 'lauf', '120', '900', '750', '1000', '0.25']) {
      expect(roh).not.toContain(verboten)
    }
    expect(h.belege).toHaveBeenCalledWith('2025-12-01', '2026-11-30')
    expect(h.fragen).toHaveBeenCalledWith({ libraryId: 'lib-1', von: new Date('2025-12-01T00:00:00.000Z'), bis: new Date('2026-12-01T00:00:00.000Z') })
  })

  it('liest mit der aufgeloesten Kennung der Library, nicht mit dem rohen Pfad (der kann ein Slug sein)', async () => {
    h.ctx.mockResolvedValue(library(true, 'lib-1'))
    const res = await GET(new NextRequest('http://localhost/api/chat/mein-slug/verbrauch/aufbewahren'), { params: Promise.resolve({ libraryId: 'mein-slug' }) })
    expect(await res.json()).toMatchObject({ zustand: 'verteilt', betragEur: 30 })
    expect(h.fragen).toHaveBeenCalledWith(expect.objectContaining({ libraryId: 'lib-1' }))
    expect(JSON.stringify(h.fragen.mock.calls)).not.toContain('mein-slug')
  })

  it('ohne Beleg, ohne Schnappschuss, unvollstaendig, nicht darin, nichts belegt: je ein Zustand, nie ein Betrag und nie 0', async () => {
    const zustand = async () => (await (await GET(anfrage(), { params })).json()) as AufbewahrenAntwort
    h.belege.mockResolvedValue([])
    expect(await zustand()).toMatchObject({ zustand: 'kein_beleg', betragEur: null, jahr: { aufbewahren: { monateBekannt: 0, betragEur: null } } })
    h.belege.mockResolvedValue([beleg({})])
    h.koepfe.mockResolvedValue([])
    h.groessen.mockResolvedValue(new Map())
    expect(await zustand()).toMatchObject({ zustand: 'kein_schnappschuss', betragEur: null })
    h.koepfe.mockResolvedValue([{ ...kopf, unvollstaendig: true, fehler: [{ name: 'doc_meta__lib-1', grund: 'nicht lesbar' }] }])
    h.groessen.mockResolvedValue(groessen([{ libraryId: 'lib-1', belegtBytes: 0 }]))
    expect(await zustand()).toMatchObject({ zustand: 'schnappschuss_unvollstaendig', betragEur: null, jahr: { aufbewahren: { monateBekannt: 0, betragEur: null } } })
    h.koepfe.mockResolvedValue([kopf])
    h.groessen.mockResolvedValue(groessen([]))
    expect(await zustand()).toMatchObject({ zustand: 'nicht_im_schnappschuss', betragEur: null })
    // Vollstaendig gemessen und wirklich ohne Sammlungen: eigener Zustand, nicht „verteilt" mit 0 €.
    h.groessen.mockResolvedValue(groessen([{ libraryId: 'lib-1', belegtBytes: 0 }]))
    expect(await zustand()).toEqual(expect.objectContaining({ zustand: 'nichts_belegt', betragEur: null }))
  })

  it('500 mit neutralem Satz, wenn das Lesen scheitert — die Meldung des Fehlers steht nur im Protokoll', async () => {
    h.belege.mockRejectedValue(new Error('Mehr als 5000 Belege im Zeitraum — Sammlung kostenbelege'))
    const res = await GET(anfrage(), { params })
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body).toEqual({ error: 'Die Kosten des Aufbewahrens konnten gerade nicht gelesen werden.' })
    expect(JSON.stringify(body)).not.toMatch(/Belege|kostenbelege|5000/)
    expect(h.logFehler).toHaveBeenCalledWith('api/chat/verbrauch/aufbewahren', expect.any(String), { error: 'Mehr als 5000 Belege im Zeitraum — Sammlung kostenbelege' })
  })
})
