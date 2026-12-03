/**
 * Oeffentliche Zahlen zum Aufbauen (Welle K7): Aus der Auswertung kommt nur
 * heraus, was anonym lesbar sein darf — und die Route haelt dieselbe
 * Zugriffsregel wie die Verbrauchsseite der Fragen.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { erschliessungAuswerten, type ErschliessungEintrag } from '@/lib/verbrauch/erschliessung-auswerten'
import type { VerbrauchAufruf } from '@/lib/verbrauch/erschliessung-typen'
import type { VerbrauchHochrechnung } from '@/lib/verbrauch/hochrechnung-typen'
import { aufbauenOeffentlich } from '@/lib/verbrauch/oeffentlich-aufbauen'

const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn(), ctx: vi.fn(), lesen: vi.fn(), kurs: vi.fn() }))
vi.mock('@clerk/nextjs/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/chat/loader', () => ({ loadLibraryChatContext: h.ctx }))
vi.mock('@/lib/repositories/erschliessung-verbrauch-repo', () => ({ leseErschliessungVerbrauchFuerAuswertung: h.lesen }))
vi.mock('@/lib/verbrauch/rechnen', async (original) => ({ ...(await original<typeof import('@/lib/verbrauch/rechnen')>()), usdEurKurs: h.kurs }))

import { GET } from '@/app/api/chat/[libraryId]/verbrauch/aufbauen/route'

function aufruf(id: string, ueber: Partial<VerbrauchAufruf> = {}): VerbrauchAufruf {
  return {
    prozessId: id, zeit: '2026-11-30T09:00:00.000Z', angabe: true, kostenStatus: 'bekannt', kostenUsd: 0.5, tokens: 2000, ausSpeicher: false,
    zeilen: [{ zweck: 'template_transform', modell: 'geheimes-modell', einheit: 'tokens', menge: 2000, promptTokens: 1500, completionTokens: 500, kostenUsd: 0.5, gescheitert: false }],
    ...ueber,
  }
}
const ocr = aufruf('p-ocr', { kostenUsd: 0.08, tokens: 0, zeilen: [{ zweck: 'ocr', modell: 'geheimes-ocr', einheit: 'seiten', menge: 80, promptTokens: null, completionTokens: null, kostenUsd: 0.08, gescheitert: false }] })
const EINTRAEGE: ErschliessungEintrag[] = [
  { jobId: 'job-geheim-1', schritt: 'extraktion', sourceItemId: 'datei-geheim-1', zeit: '2026-11-30T09:01:00.000Z', aufrufe: [ocr] },
  { jobId: 'job-geheim-1', schritt: 'transformation', sourceItemId: 'datei-geheim-1', zeit: '2026-12-02T10:00:00.000Z', aufrufe: [aufruf('p1'), aufruf('p2', { kostenStatus: 'unbekannt', kostenUsd: null })] },
]

/** Ohne Hochrechnung: kein Betrag (null, nicht 0); der Anteil ist dann 1 — alles Gezeigte ist gemessen. */
const OHNE_SCHAETZUNG = { hochgerechnetEnergieWh: null, energieUnvollstaendig: false, hochgerechnetEur: null, hochgerechnetDokumente: 0, hochgerechnetMenge: { seiten: 0, sekunden: 0, zeichen: 0 }, gemessenAnteil: 1, gemessenAnteilMindestens: false }
const HOCHRECHNUNG: VerbrauchHochrechnung = {
  lauf: 'lauf-geheim', datum: '2026-12-03T08:00:00.000Z', art: 'pdf', einheit: 'seiten', menge: 1000, dokumente: 40,
  preisJeEinheitUsd: 0.001, kostenUsd: 1, ohneModell: false, stichprobe: { zeilen: 5, jobs: 5, menge: 286, libraries: 3 },
}
const GESCHAETZT: ErschliessungEintrag = { jobId: 'nachtrag:lauf-geheim:pdf:seiten', schritt: 'extraktion', zeit: HOCHRECHNUNG.datum, aufrufe: [], herkunft: 'hochgerechnet', hochrechnung: HOCHRECHNUNG }

describe('aufbauenOeffentlich', () => {
  it('fuehrt die Hochrechnung getrennt: Betrag, Dokumente, gemessener Anteil, Tag — ohne Preis und Stichprobe', () => {
    const a = aufbauenOeffentlich(erschliessungAuswerten([...EINTRAEGE, GESCHAETZT]), { kurs: 0.9, abgeschnitten: false })
    expect(a.hochrechnungVom).toBe('2026-12-03')
    // Der gemessene Betrag bleibt, was er war.
    expect(a.gesamt).toMatchObject({ kostenEur: 0.522, kostenStatus: 'untergrenze', hochgerechnetEur: 0.9, hochgerechnetDokumente: 40 })
    expect(a.gesamt.gemessenAnteil).toBeCloseTo(0.58 / 1.58)
    // Der gemessene Betrag ist eine Untergrenze — der Anteil auch.
    expect(a.gesamt.gemessenAnteilMindestens).toBe(true)
    expect(a.schritte[0]).toMatchObject({ schritt: 'extraktion', kostenEur: 0.072, hochgerechnetEur: 0.9, hochgerechnetDokumente: 40 })
    expect(a.schritte[1]).toMatchObject({ schritt: 'transformation', hochgerechnetEur: null, hochgerechnetDokumente: 0 })
    const roh = JSON.stringify(a)
    for (const verboten of ['stichprobe', 'preisJeEinheit', 'lauf-geheim', 'posten']) expect(roh).not.toContain(verboten)
  })

  it('nennt die Mengen der hochgerechneten Posten je Einheit — nur Zahlen, ohne Modell, Preis und Rueckfall (2.102.0)', () => {
    const posten = (schritt: ErschliessungEintrag['schritt'], ueber: Partial<VerbrauchHochrechnung>): ErschliessungEintrag => ({
      jobId: `nachtrag:lauf-geheim:${schritt}:${ueber.einheit}:${ueber.modell ?? ''}`, schritt, zeit: HOCHRECHNUNG.datum, aufrufe: [], herkunft: 'hochgerechnet',
      hochrechnung: { ...HOCHRECHNUNG, art: null, ...ueber },
    })
    const a = aufbauenOeffentlich(erschliessungAuswerten([
      ...EINTRAEGE, GESCHAETZT,
      posten('extraktion', { art: 'aufnahme', einheit: 'sekunden', menge: 7200, dokumente: 3 }),
      posten('extraktion', { art: 'pdf', einheit: 'dokumente', menge: 5, dokumente: 5 }),
      posten('transformation', { einheit: 'zeichen', menge: 403000.4, dokumente: 3, modell: 'geheimes-modell', preisJeModell: true, rueckfall: null }),
      posten('transformation', { einheit: 'artefakte', menge: 2, dokumente: 2, modell: null, preisJeModell: false, rueckfall: 'umfang_unbekannt', abgezogenDokumente: 1 }),
      posten('einbettung', { einheit: 'zeichen', menge: 370000, dokumente: 2, rueckfall: null }),
    ]), { kurs: 0.9, abgeschnitten: false })
    const schritt = (name: string) => a.schritte.find((s) => s.schritt === name)
    // Extraktion: 40 + 3 + 5 Dokumente, davon 1.000 Seiten und 7.200 Sekunden in ihrer Einheit; Stueck-Posten tragen keine weitere Menge.
    expect(schritt('extraktion')).toMatchObject({ hochgerechnetDokumente: 48, hochgerechnetMenge: { seiten: 1000, sekunden: 7200, zeichen: 0 } })
    expect(schritt('transformation')).toMatchObject({ hochgerechnetDokumente: 5, hochgerechnetMenge: { seiten: 0, sekunden: 0, zeichen: 403000 } })
    expect(schritt('einbettung')).toMatchObject({ jobs: 0, hochgerechnetDokumente: 2, hochgerechnetMenge: { seiten: 0, sekunden: 0, zeichen: 370000 } })
    expect(a.gesamt).toMatchObject({ hochgerechnetDokumente: 55, hochgerechnetMenge: { seiten: 1000, sekunden: 7200, zeichen: 773000 } })
    const roh = JSON.stringify(a)
    for (const verboten of ['modell', 'geheim', 'preisJeModell', 'rueckfall', 'umfang_unbekannt', 'abgezogen', 'stichprobe', 'preisJeEinheit', 'posten']) expect(roh).not.toContain(verboten)
  })

  it('zaehlt gemessen verschiedene Quelldateien statt Laeufe und laesst Laeufe ohne Quelle aus der Zahl', () => {
    const lauf = (jobId: string, sourceItemId: string | null): ErschliessungEintrag => ({ jobId, schritt: 'extraktion', sourceItemId, zeit: '2026-11-30T09:01:00.000Z', aufrufe: [ocr] })
    const a = aufbauenOeffentlich(erschliessungAuswerten([
      // Dieselbe Datei zweimal erschlossen, eine zweite einmal, dazu 40 nachgetragene Laeufe ohne Quelle.
      lauf('j1', 'datei-a'), lauf('j2', 'datei-a'), lauf('j3', 'datei-b'),
      ...Array.from({ length: 40 }, (_, i) => lauf(`alt-${i}`, null)),
      { ...GESCHAETZT, hochrechnung: { ...HOCHRECHNUNG, dokumente: 100 } },
    ]), { kurs: 0.9, abgeschnitten: false })
    expect(a.schritte[0]).toMatchObject({ schritt: 'extraktion', jobs: 43, quellen: 2, hochgerechnetDokumente: 100 })
    expect(a.gesamt).toMatchObject({ jobs: 43, quellen: 2 })
    const roh = JSON.stringify(a)
    for (const verboten of ['datei-a', 'datei-b', 'sourceItemId', 'jobsOhneQuelle']) expect(roh).not.toContain(verboten)
  })

  it('rechnet in Euro um und kuerzt die Zeit auf den Tag', () => {
    const a = aufbauenOeffentlich(erschliessungAuswerten(EINTRAEGE), { kurs: 0.9, abgeschnitten: false })
    expect(a).toMatchObject({ kostenVerfuegbar: true, abgeschnitten: false, von: '2026-11-30', bis: '2026-12-02', hochrechnungVom: null })
    expect(a.gesamt).toEqual({ jobs: 1, quellen: 1, aufrufe: 3, ohneAngabe: 0, tokens: 4000, seiten: 80, sekunden: 0, kostenEur: 0.522, kostenStatus: 'untergrenze', ...OHNE_SCHAETZUNG, gemessenAnteilMindestens: true, energieWh: 97.6 })
    expect(a.schritte).toEqual([
      { schritt: 'extraktion', jobs: 1, quellen: 1, tokens: 0, seiten: 80, sekunden: 0, kostenEur: 0.072, kostenStatus: 'bekannt', ...OHNE_SCHAETZUNG, energieWh: 96 },
      { schritt: 'transformation', jobs: 1, quellen: 1, tokens: 4000, seiten: 0, sekunden: 0, kostenEur: 0.45, kostenStatus: 'untergrenze', ...OHNE_SCHAETZUNG, gemessenAnteilMindestens: true, energieWh: 1.6 },
    ])
  })

  it('nennt ohne Kurs keinen Euro-Betrag, der Status bleibt', () => {
    const a = aufbauenOeffentlich(erschliessungAuswerten(EINTRAEGE), { kurs: null, abgeschnitten: true })
    expect(a).toMatchObject({ kostenVerfuegbar: false, abgeschnitten: true })
    expect(a.gesamt).toMatchObject({ kostenEur: null, kostenStatus: 'untergrenze' })
    expect(a.schritte.every((s) => s.kostenEur === null)).toBe(true)
  })

  it('nennt die Energie je Schritt und gesamt, gemessen und hochgerechnet getrennt (2.103.0)', () => {
    const a = aufbauenOeffentlich(erschliessungAuswerten([...EINTRAEGE, GESCHAETZT]), { kurs: null, abgeschnitten: false })
    // Gemessen: 80 Seiten je 1,2 Wh, 4.000 Tokens je 0,4 Wh/1.000. Hochgerechnet (aelterer Posten ohne Feld): 1.000 Seiten aus der Menge.
    expect(a.schritte[0]).toMatchObject({ energieWh: 96, hochgerechnetEnergieWh: 1200, energieUnvollstaendig: false })
    expect(a.schritte[1]).toMatchObject({ energieWh: 1.6, hochgerechnetEnergieWh: null, energieUnvollstaendig: false })
    expect(a.gesamt).toMatchObject({ energieWh: 97.6, hochgerechnetEnergieWh: 1200, energieUnvollstaendig: false })
  })

  it('kennzeichnet die Energie als unvollstaendig: Aufruf ohne Angabe, aelterer Posten je Zeichen ohne Feld', () => {
    const ohne: ErschliessungEintrag = { jobId: 'j9', schritt: 'uebersetzung', zeit: '2026-12-01T10:00:00.000Z', aufrufe: [{ prozessId: 'p9', zeit: '2026-12-01T10:00:00.000Z', angabe: false, kostenStatus: null, kostenUsd: null, tokens: null, ausSpeicher: null, zeilen: [] }] }
    const alt: ErschliessungEintrag = { ...GESCHAETZT, schritt: 'einbettung', hochrechnung: { ...HOCHRECHNUNG, art: null, einheit: 'zeichen', menge: 5000 } }
    const a = aufbauenOeffentlich(erschliessungAuswerten([...EINTRAEGE, ohne, alt]), { kurs: null, abgeschnitten: false })
    const schritt = (name: string) => a.schritte.find((s) => s.schritt === name)
    // Kein Aufruf mit Angabe: keine Zahl (null), nicht 0.
    expect(schritt('uebersetzung')).toMatchObject({ energieWh: null, hochgerechnetEnergieWh: null, energieUnvollstaendig: true })
    // Aelterer Posten je Zeichen: Energie unbekannt, kein Ersatzwert.
    expect(schritt('einbettung')).toMatchObject({ energieWh: null, hochgerechnetEnergieWh: null, energieUnvollstaendig: true })
    expect(a.gesamt).toMatchObject({ energieWh: 97.6, hochgerechnetEnergieWh: null, energieUnvollstaendig: true })
  })

  it('bleibt ohne Messwerte leer statt 0 Euro zu melden', () => {
    const a = aufbauenOeffentlich(erschliessungAuswerten([]), { kurs: 0.9, abgeschnitten: false })
    expect(a).toMatchObject({ von: null, bis: null, schritte: [], gesamt: { aufrufe: 0, kostenEur: null, kostenStatus: null, energieWh: null, hochgerechnetEnergieWh: null, energieUnvollstaendig: false } })
  })
})

describe('GET /api/chat/[libraryId]/verbrauch/aufbauen', () => {
  const params = Promise.resolve({ libraryId: 'lib-1' })
  const anfrage = () => new NextRequest('http://localhost/api/chat/lib-1/verbrauch/aufbauen')
  const library = (isPublic: boolean) => ({ library: { id: 'lib-1', config: { publicPublishing: { isPublic } } } })

  beforeEach(() => {
    vi.clearAllMocks()
    h.auth.mockResolvedValue({ userId: null })
    h.currentUser.mockResolvedValue(null)
    h.kurs.mockReturnValue(0.9)
    h.lesen.mockResolvedValue({ eintraege: [...EINTRAEGE, GESCHAETZT], abgeschnitten: false })
  })

  it('404 bei unbekannter Library', async () => {
    h.ctx.mockResolvedValue(null)
    const res = await GET(anfrage(), { params })
    expect(res.status).toBe(404)
    expect(h.lesen).not.toHaveBeenCalled()
  })

  it('401 bei nicht oeffentlicher Library ohne Anmeldung', async () => {
    h.ctx.mockResolvedValue(library(false))
    const res = await GET(anfrage(), { params })
    expect(res.status).toBe(401)
    expect(h.lesen).not.toHaveBeenCalled()
  })

  it('angemeldet ist auch eine nicht oeffentliche Library lesbar', async () => {
    h.auth.mockResolvedValue({ userId: 'user-1' })
    h.ctx.mockResolvedValue(library(false))
    expect((await GET(anfrage(), { params })).status).toBe(200)
  })

  it('liefert anonym nur Zahlen: kein Modell, keine Job- oder Datei-Kennung', async () => {
    h.ctx.mockResolvedValue(library(true))
    const res = await GET(anfrage(), { params })
    expect(res.status).toBe(200)
    const body = (await res.json()) as Record<string, unknown>
    // Welle K5: bewusst erweitert um den hochgerechneten Teil — Betrag, Zahl der Dokumente, Anteil, Tag.
    // Nachbesserung: bewusst erweitert um quellen — die ZAHL verschiedener Quelldateien, nie eine Kennung.
    // 2.102.0: bewusst erweitert um hochgerechnetMenge — Seiten, Sekunden und Zeichen der Schaetzung, nur Zahlen.
    // 2.103.0: bewusst erweitert um die Energie — energieWh, hochgerechnetEnergieWh (Zahl oder null) und energieUnvollstaendig.
    expect(Object.keys(body).sort()).toEqual(['abgeschnitten', 'bis', 'gesamt', 'hochrechnungVom', 'kostenVerfuegbar', 'schritte', 'von'])
    expect(Object.keys(body.gesamt as object).sort()).toEqual(['aufrufe', 'energieUnvollstaendig', 'energieWh', 'gemessenAnteil', 'gemessenAnteilMindestens', 'hochgerechnetDokumente', 'hochgerechnetEnergieWh', 'hochgerechnetEur', 'hochgerechnetMenge', 'jobs', 'kostenEur', 'kostenStatus', 'ohneAngabe', 'quellen', 'seiten', 'sekunden', 'tokens'])
    for (const s of body.schritte as object[]) {
      expect(Object.keys(s).sort()).toEqual(['energieUnvollstaendig', 'energieWh', 'gemessenAnteil', 'gemessenAnteilMindestens', 'hochgerechnetDokumente', 'hochgerechnetEnergieWh', 'hochgerechnetEur', 'hochgerechnetMenge', 'jobs',
        'kostenEur', 'kostenStatus', 'quellen', 'schritt', 'seiten', 'sekunden', 'tokens'])
    }
    for (const zahlen of [body.gesamt, ...(body.schritte as object[])] as Array<{ hochgerechnetMenge: object; energieWh: unknown; hochgerechnetEnergieWh: unknown; energieUnvollstaendig: unknown }>) {
      for (const wh of [zahlen.energieWh, zahlen.hochgerechnetEnergieWh]) expect(wh === null || typeof wh === 'number').toBe(true)
      expect(typeof zahlen.energieUnvollstaendig).toBe('boolean')
      expect(Object.keys(zahlen.hochgerechnetMenge).sort()).toEqual(['seiten', 'sekunden', 'zeichen'])
      expect(Object.values(zahlen.hochgerechnetMenge).every((n) => typeof n === 'number')).toBe(true)
    }
    const roh = JSON.stringify(body)
    for (const verboten of ['modelle', 'modell', 'jobId', 'sourceItemId', 'prozessId', 'geheim', 'zweck', 'kostenUsd', 'stichprobe', 'preisJeEinheit', 'posten', 'lauf']) {
      expect(roh).not.toContain(verboten)
    }
  })

  it('500 mit neutralem Satz, wenn das Lesen scheitert — kein leeres Ergebnis', async () => {
    h.ctx.mockResolvedValue(library(true))
    h.lesen.mockRejectedValue(new Error('Datenbank nicht erreichbar'))
    const res = await GET(anfrage(), { params })
    expect(res.status).toBe(500)
    // K6-Nachbesserung: Die Meldung des Fehlers geht ins Protokoll, nicht an anonyme Besucher.
    expect(await res.json()).toEqual({ error: 'Die Kosten des Aufbauens konnten gerade nicht gelesen werden.' })
  })

  it('liest mit der aufgeloesten Kennung der Library, nicht mit dem rohen Pfad (der kann ein Slug sein)', async () => {
    h.ctx.mockResolvedValue(library(true))
    const res = await GET(new NextRequest('http://localhost/api/chat/mein-slug/verbrauch/aufbauen'), { params: Promise.resolve({ libraryId: 'mein-slug' }) })
    expect(res.status).toBe(200)
    expect(h.lesen).toHaveBeenCalledWith('lib-1')
  })
})
