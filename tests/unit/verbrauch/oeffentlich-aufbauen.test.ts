/**
 * Oeffentliche Zahlen zum Aufbauen (Welle K7): Aus der Auswertung kommt nur
 * heraus, was anonym lesbar sein darf — und die Route haelt dieselbe
 * Zugriffsregel wie die Verbrauchsseite der Fragen.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { erschliessungAuswerten, type ErschliessungEintrag } from '@/lib/verbrauch/erschliessung-auswerten'
import type { VerbrauchAufruf } from '@/lib/verbrauch/erschliessung-typen'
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
  { jobId: 'job-geheim-1', schritt: 'extraktion', zeit: '2026-11-30T09:01:00.000Z', aufrufe: [ocr] },
  { jobId: 'job-geheim-1', schritt: 'transformation', zeit: '2026-12-02T10:00:00.000Z', aufrufe: [aufruf('p1'), aufruf('p2', { kostenStatus: 'unbekannt', kostenUsd: null })] },
]

describe('aufbauenOeffentlich', () => {
  it('rechnet in Euro um und kuerzt die Zeit auf den Tag', () => {
    const a = aufbauenOeffentlich(erschliessungAuswerten(EINTRAEGE), { kurs: 0.9, abgeschnitten: false })
    expect(a).toMatchObject({ kostenVerfuegbar: true, abgeschnitten: false, von: '2026-11-30', bis: '2026-12-02' })
    expect(a.gesamt).toEqual({ jobs: 1, aufrufe: 3, ohneAngabe: 0, tokens: 4000, seiten: 80, sekunden: 0, kostenEur: 0.522, kostenStatus: 'untergrenze' })
    expect(a.schritte).toEqual([
      { schritt: 'extraktion', jobs: 1, tokens: 0, seiten: 80, sekunden: 0, kostenEur: 0.072, kostenStatus: 'bekannt' },
      { schritt: 'transformation', jobs: 1, tokens: 4000, seiten: 0, sekunden: 0, kostenEur: 0.45, kostenStatus: 'untergrenze' },
    ])
  })

  it('nennt ohne Kurs keinen Euro-Betrag, der Status bleibt', () => {
    const a = aufbauenOeffentlich(erschliessungAuswerten(EINTRAEGE), { kurs: null, abgeschnitten: true })
    expect(a).toMatchObject({ kostenVerfuegbar: false, abgeschnitten: true })
    expect(a.gesamt).toMatchObject({ kostenEur: null, kostenStatus: 'untergrenze' })
    expect(a.schritte.every((s) => s.kostenEur === null)).toBe(true)
  })

  it('bleibt ohne Messwerte leer statt 0 Euro zu melden', () => {
    const a = aufbauenOeffentlich(erschliessungAuswerten([]), { kurs: 0.9, abgeschnitten: false })
    expect(a).toMatchObject({ von: null, bis: null, schritte: [], gesamt: { aufrufe: 0, kostenEur: null, kostenStatus: null } })
  })
})

describe('GET /api/chat/[libraryId]/verbrauch/aufbauen', () => {
  const params = Promise.resolve({ libraryId: 'lib-1' })
  const anfrage = () => new NextRequest('http://localhost/api/chat/lib-1/verbrauch/aufbauen')
  const library = (isPublic: boolean) => ({ library: { config: { publicPublishing: { isPublic } } } })

  beforeEach(() => {
    vi.clearAllMocks()
    h.auth.mockResolvedValue({ userId: null })
    h.currentUser.mockResolvedValue(null)
    h.kurs.mockReturnValue(0.9)
    h.lesen.mockResolvedValue({ eintraege: EINTRAEGE, abgeschnitten: false })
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
    expect(Object.keys(body).sort()).toEqual(['abgeschnitten', 'bis', 'gesamt', 'kostenVerfuegbar', 'schritte', 'von'])
    expect(Object.keys(body.gesamt as object).sort()).toEqual(['aufrufe', 'jobs', 'kostenEur', 'kostenStatus', 'ohneAngabe', 'seiten', 'sekunden', 'tokens'])
    for (const s of body.schritte as object[]) {
      expect(Object.keys(s).sort()).toEqual(['jobs', 'kostenEur', 'kostenStatus', 'schritt', 'seiten', 'sekunden', 'tokens'])
    }
    const roh = JSON.stringify(body)
    for (const verboten of ['modelle', 'modell', 'jobId', 'sourceItemId', 'prozessId', 'geheim', 'zweck', 'kostenUsd']) {
      expect(roh).not.toContain(verboten)
    }
  })

  it('500 mit Meldung, wenn das Lesen scheitert — kein leeres Ergebnis', async () => {
    h.ctx.mockResolvedValue(library(true))
    h.lesen.mockRejectedValue(new Error('Datenbank nicht erreichbar'))
    const res = await GET(anfrage(), { params })
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Datenbank nicht erreichbar' })
  })
})
