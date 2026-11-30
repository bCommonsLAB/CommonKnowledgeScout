/**
 * Welle K5, Teil 1: Messwert des Secretary → gemessener Aufruf, und der Lauf,
 * der alle Eintraege einer Library nachtraegt. Ohne Netz, ohne Datenbank.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ ids: vi.fn(), speichern: vi.fn(), hochrechnungen: vi.fn() }))
vi.mock('@/lib/repositories/erschliessung-hochrechnung-repo', () => ({ leseGespeicherteProzessIds: h.ids, leseHochrechnungen: h.hochrechnungen }))
vi.mock('@/lib/repositories/erschliessung-verbrauch-repo', () => ({ speichereVerbrauchAufruf: h.speichern }))
vi.mock('@/lib/env', () => ({ getSecretaryConfig: () => ({ baseUrl: 'https://s.example/api', apiKey: 'key' }) }))

import { kodiereQuellKennung } from '@/lib/secretary/korrelation'
import { leseSecretaryMesswerte, type SecretaryMesswertEintrag } from '@/lib/secretary/metrics'
import { ordneMesswertEin } from '@/lib/verbrauch/nachtrag-messwerte'
import { NACHTRAG_MAX_SEITEN, trageMesswerteNach } from '@/lib/verbrauch/nachtrag-messwerte-lauf'

const JETZT = '2026-11-30T12:00:00.000Z'

function eintrag(ueber: Partial<SecretaryMesswertEintrag> = {}): SecretaryMesswertEintrag {
  return {
    timestamp: '2026-11-29T10:15:02.114000+00:00', process_id: 'proc-1', processor: 'pdf', endpoint: '/jobs/pdf', status: 'success',
    async_processing: false, from_cache: false, duration_seconds: 41.2, models: ['mistral-ocr-latest'], total_tokens: 0, cost: 0.012,
    cost_currency: 'USD', cost_status: 'known', priced_requests: 1, unpriced_requests: 0,
    requests: [{ purpose: 'mistral_ocr', model: 'mistral-ocr-latest', unit: 'pages', tokens: 0, prompt_tokens: null, completion_tokens: null, pages: 12, cost: 0.012 }],
    correlation: { library_id: 'lib-1', job_id: 'job-1', source_item_id: 'item-9' },
    ...ueber,
  }
}

describe('ordneMesswertEin', () => {
  it('uebernimmt requests als Zeilen, Zeit in UTC und dieselbe Kennung wie der Secretary', () => {
    const e = ordneMesswertEin(eintrag(), JETZT)
    if (e.art !== 'speichern') throw new Error('erwartet: speichern')
    expect(e.schluessel).toEqual({ jobId: 'job-1', schritt: 'extraktion', sourceItemId: 'item-9' })
    expect(e.aufruf).toMatchObject({ prozessId: 'proc-1', zeit: '2026-11-29T10:15:02.114Z', angabe: true, kostenStatus: 'bekannt', kostenUsd: 0.012, ausSpeicher: false })
    expect(e.aufruf.zeilen).toEqual([{ zweck: 'mistral_ocr', modell: 'mistral-ocr-latest', einheit: 'seiten', menge: 12, promptTokens: null, completionTokens: null, kostenUsd: 0.012, gescheitert: false }])
    expect(e).toMatchObject({ unbekannterProzessor: null, seitenUnbekannt: false, ohneZeit: false })
  })

  it('bildet vor K3 genau eine Zeile aus dem Eintrag selbst', () => {
    const e = ordneMesswertEin(eintrag({ processor: 'transformer', requests: null, models: ['m1', 'm2'], total_tokens: 3449, cost: 0.001172 }), JETZT)
    if (e.art !== 'speichern') throw new Error('erwartet: speichern')
    expect(e.schluessel.schritt).toBe('transformation')
    expect(e.aufruf.zeilen).toEqual([{ zweck: 'transformer', modell: 'm1, m2', einheit: 'tokens', menge: 3449, promptTokens: null, completionTokens: null, kostenUsd: 0.001172, gescheitert: false }])
  })

  it('uebernimmt den Platzhalter „1 Token" der OCR nicht als Menge', () => {
    const e = ordneMesswertEin(eintrag({ requests: undefined, total_tokens: 1, cost: 0.03 }), JETZT)
    if (e.art !== 'speichern') throw new Error('erwartet: speichern')
    expect(e.seitenUnbekannt).toBe(true)
    expect(e.aufruf).toMatchObject({ tokens: 0, kostenUsd: 0.03 })
    expect(e.aufruf.zeilen[0]).toMatchObject({ einheit: 'tokens', menge: 0, kostenUsd: 0.03 })
    // Ein Token bei einem anderen Prozessor ist kein Platzhalter.
    const rag = ordneMesswertEin(eintrag({ processor: 'rag', requests: null, total_tokens: 1 }), JETZT)
    expect(rag.art === 'speichern' && rag.aufruf.zeilen[0].menge).toBe(1)
  })

  it('ueberspringt media, meldet Eintraege ohne Job und raet bei unbekanntem Prozessor nicht', () => {
    expect(ordneMesswertEin(eintrag({ processor: 'media', requests: [] }), JETZT)).toEqual({ art: 'media' })
    expect(ordneMesswertEin(eintrag({ correlation: { library_id: 'lib-1' } }), JETZT)).toEqual({ art: 'ohne_job' })
    const neu = ordneMesswertEin(eintrag({ processor: 'booklet', requests: [] }), JETZT)
    expect(neu).toMatchObject({ art: 'speichern', unbekannterProzessor: 'booklet', schluessel: { schritt: 'nicht_zugeordnet' } })
  })

  it('ordnet jeden bekannten Prozessor seinem Schritt zu', () => {
    const schritt = (processor: string) => {
      const e = ordneMesswertEin(eintrag({ processor, requests: [] }), JETZT)
      return e.art === 'speichern' ? e.schluessel.schritt : e.art
    }
    expect(['pdf', 'audio', 'video', 'office', 'rag', 'image-analyzer', 'text2image', 'transformer'].map(schritt))
      .toEqual(['extraktion', 'extraktion', 'extraktion', 'extraktion', 'einbettung', 'bildanalyse', 'cover', 'transformation'])
  })

  it('bildet den Kostenstatus ab und markiert gescheiterte Aufrufe', () => {
    const status = (cost_status: SecretaryMesswertEintrag['cost_status']) => {
      const e = ordneMesswertEin(eintrag({ cost_status }), JETZT)
      return e.art === 'speichern' ? e.aufruf.kostenStatus : null
    }
    expect((['known', 'partial', 'unknown', 'cache', 'free'] as const).map(status)).toEqual(['bekannt', 'untergrenze', 'unbekannt', 'aus_speicher', 'kostenlos'])
    const k3 = ordneMesswertEin(eintrag({ processor: 'transformer', status: 'error', requests: [{ purpose: 'template_transform', model: 'm1', unit: 'tokens', tokens: 900, prompt_tokens: 800, completion_tokens: 100, cost: 0.002, failed: true }] }), JETZT)
    expect(k3.art === 'speichern' && k3.aufruf.zeilen[0].gescheitert).toBe(true)
    const alt = ordneMesswertEin(eintrag({ processor: 'transformer', status: 'error', requests: null }), JETZT)
    expect(alt.art === 'speichern' && alt.aufruf.zeilen[0].gescheitert).toBe(true)
  })

  it('liest die kodierte Quell-Kennung zurueck und nimmt ohne Zeit die des Nachtrags', () => {
    const id = 'L1ZvcmhhYmVuL0RhdGVpLnBkZg=='
    const e = ordneMesswertEin(eintrag({ timestamp: null, correlation: { library_id: 'lib-1', job_id: 'job-1', source_item_id: kodiereQuellKennung(id) } }), JETZT)
    expect(e).toMatchObject({ art: 'speichern', ohneZeit: true, schluessel: { sourceItemId: id }, aufruf: { zeit: JETZT } })
  })
})

describe('ordneMesswertEin: Eintraege, die selbst nicht stimmen', () => {
  it('ordnet einen Eintrag ohne Lauf-Kennung und eine Zeile ohne Menge als fehlerhaft ein, statt zu werfen', () => {
    expect(ordneMesswertEin(eintrag({ process_id: '' }), JETZT)).toEqual({ art: 'fehlerhaft', grund: 'ohne process_id' })
    const ohneSeiten = eintrag({ requests: [{ purpose: 'mistral_ocr', model: 'ocr', unit: 'pages', tokens: 0, prompt_tokens: null, completion_tokens: null, cost: 0.012 }] })
    expect(ordneMesswertEin(ohneSeiten, JETZT)).toEqual({ art: 'fehlerhaft', grund: expect.stringContaining('nennt keine Menge') })
    const ohneSekunden = eintrag({ processor: 'audio', requests: [{ purpose: 'transcription', model: 't', unit: 'seconds', tokens: 0, prompt_tokens: null, completion_tokens: null, cost: 0.02 }] })
    expect(ordneMesswertEin(ohneSekunden, JETZT)).toMatchObject({ art: 'fehlerhaft' })
  })
})

describe('Messwerte mit requests lesen', () => {
  it('verwirft wegen eines kaputten Eintrags nicht die ganze Seite: nennt ihn mit Kennung und Grund', async () => {
    const SUMME = { requests: 3, total_tokens: 0, cost: 0.012, cost_currency: 'USD', cost_status: 'known', cost_status_counts: { known: 3, partial: 0, unknown: 0, cache: 0, free: 0 } }
    const kaputt = { ...eintrag({ process_id: 'p-kaputt' }), requests: [{ purpose: 'x', model: 'm', unit: 'bananen', tokens: 0, prompt_tokens: null, completion_tokens: null, cost: 0 }] }
    const body = { status: 'success', data: { filter: { library_id: 'lib-1', job_id: null, from: null, to: null, processor: null }, totals: SUMME, groups: [], entries: [eintrag(), kaputt, 'kein Objekt'], paging: { offset: 0, limit: 100, next_offset: null } } }
    const daten = await leseSecretaryMesswerte({ libraryId: 'lib-1', includeEntries: true, fetchImpl: (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch })
    expect(daten.entries?.map((e) => e.process_id)).toEqual(['proc-1'])
    expect(daten.fehlerhafteEintraege).toEqual([
      { prozessId: 'p-kaputt', grund: expect.stringContaining('requests.0.unit') },
      { prozessId: null, grund: expect.any(String) },
    ])
  })

  it('nimmt requests an, auch null und fehlend', async () => {
    const SUMME = { requests: 3, total_tokens: 0, cost: 0.012, cost_currency: 'USD', cost_status: 'known', cost_status_counts: { known: 3, partial: 0, unknown: 0, cache: 0, free: 0 } }
    const { requests: _weg, ...ohne } = eintrag({ process_id: 'p3' })
    const body = { status: 'success', data: { filter: { library_id: 'lib-1', job_id: null, from: null, to: null, processor: null }, totals: SUMME, groups: [], entries: [eintrag(), eintrag({ process_id: 'p2', requests: null }), ohne], paging: { offset: 0, limit: 100, next_offset: null } } }
    const daten = await leseSecretaryMesswerte({ libraryId: 'lib-1', includeEntries: true, fetchImpl: (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch })
    expect(daten.entries?.map((e) => e.requests?.length ?? null)).toEqual([1, null, null])
  })
})

describe('trageMesswerteNach', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    h.ids.mockResolvedValue(new Set(['schon-da']))
    h.speichern.mockResolvedValue('gespeichert')
    h.hochrechnungen.mockResolvedValue([])
  })
  const seiten = (...s: SecretaryMesswertEintrag[][]) => vi.fn(async (offset: number) => ({ entries: s[offset] ?? [], nextOffset: offset + 1 < s.length ? offset + 1 : null, fehlerhaft: [] }))

  it('blaettert durch alle Seiten, speichert neue und zaehlt den Rest mit Grund', async () => {
    const leseSeite = seiten(
      [eintrag(), eintrag({ process_id: 'schon-da' }), eintrag({ process_id: 'p-media', processor: 'media', requests: [] })],
      [eintrag({ process_id: 'p-ohne', correlation: {} }), eintrag({ process_id: 'p-neu', processor: 'booklet', requests: [] }), eintrag({ process_id: 'p-alt', requests: null, total_tokens: 1 }), eintrag()],
    )
    const e = await trageMesswerteNach({ libraryId: 'lib-1', vorschau: false, jetzt: JETZT, leseSeite })
    expect(leseSeite).toHaveBeenCalledTimes(2)
    // Der zweite „proc-1" ist derselbe Lauf: einmal gespeichert, einmal schon vorhanden.
    expect(e).toMatchObject({ gelesen: 7, gespeichert: 3, schonVorhanden: 2, ohneJob: 1, uebersprungenMedia: 1, seitenUnbekannt: 1, abgeschnitten: false })
    expect(e.unbekannteProzessoren).toEqual([{ prozessor: 'booklet', eintraege: 1 }])
    expect(e.jeSchritt).toEqual({ extraktion: 2, nicht_zugeordnet: 1 })
    expect(h.speichern).toHaveBeenCalledTimes(3)
    expect(h.speichern.mock.calls[0]).toEqual([{ libraryId: 'lib-1', jobId: 'job-1', schritt: 'extraktion', sourceItemId: 'item-9' }, expect.objectContaining({ prozessId: 'proc-1' })])
  })

  it('zaehlt als schon vorhanden, was das Repository so meldet', async () => {
    h.speichern.mockResolvedValue('schon_vorhanden')
    const e = await trageMesswerteNach({ libraryId: 'lib-1', vorschau: false, jetzt: JETZT, leseSeite: seiten([eintrag()]) })
    expect(e).toMatchObject({ gespeichert: 0, schonVorhanden: 1 })
  })

  it('schreibt in der Vorschau nichts und zaehlt dasselbe', async () => {
    const e = await trageMesswerteNach({ libraryId: 'lib-1', vorschau: true, jetzt: JETZT, leseSeite: seiten([eintrag(), eintrag({ process_id: 'schon-da' })]) })
    expect(h.speichern).not.toHaveBeenCalled()
    expect(e).toMatchObject({ gelesen: 2, gespeichert: 1, schonVorhanden: 1 })
  })

  it('meldet die Obergrenze der Abrufe statt still aufzuhoeren, und wirft, wenn das Blaettern nicht vorankommt', async () => {
    const endlos = vi.fn(async (offset: number) => ({ entries: [], nextOffset: offset + 1, fehlerhaft: [] }))
    expect((await trageMesswerteNach({ libraryId: 'lib-1', vorschau: true, jetzt: JETZT, leseSeite: endlos })).abgeschnitten).toBe(true)
    expect(endlos).toHaveBeenCalledTimes(NACHTRAG_MAX_SEITEN)
    await expect(trageMesswerteNach({ libraryId: 'lib-1', vorschau: true, jetzt: JETZT, leseSeite: async () => ({ entries: [], nextOffset: 0, fehlerhaft: [] }) })).rejects.toThrow(/Blaettern/)
  })

  it('ueberspringt fehlerhafte Eintraege, zaehlt sie mit Grund und verarbeitet den Rest — in Vorschau und Lauf gleich', async () => {
    const ohneMenge = eintrag({ process_id: 'p-ohne-menge', requests: [{ purpose: 'mistral_ocr', model: 'ocr', unit: 'pages', tokens: 0, prompt_tokens: null, completion_tokens: null, cost: 0.012 }] })
    const leseSeite = () => vi.fn(async () => ({
      entries: [eintrag({ process_id: '' }), ohneMenge, eintrag({ process_id: 'p-gut' })],
      nextOffset: null, fehlerhaft: [{ prozessId: 'p-schema', grund: 'requests.0.unit: Invalid enum value' }],
    }))
    const lauf = await trageMesswerteNach({ libraryId: 'lib-1', vorschau: false, jetzt: JETZT, leseSeite: leseSeite() })
    expect(lauf).toMatchObject({ gelesen: 4, gespeichert: 1, fehlerhaft: 3 })
    expect(lauf.fehlerhafteEintraege).toEqual([
      { prozessId: 'p-schema', grund: 'requests.0.unit: Invalid enum value' },
      { prozessId: null, grund: 'ohne process_id' },
      { prozessId: 'p-ohne-menge', grund: expect.stringContaining('nennt keine Menge') },
    ])
    expect(h.speichern).toHaveBeenCalledTimes(1)
    vi.clearAllMocks()
    h.ids.mockResolvedValue(new Set())
    h.hochrechnungen.mockResolvedValue([])
    const vorschau = await trageMesswerteNach({ libraryId: 'lib-1', vorschau: true, jetzt: JETZT, leseSeite: leseSeite() })
    expect(h.speichern).not.toHaveBeenCalled()
    expect(vorschau).toEqual(lauf)
  })

  it('meldet, dass eine bestehende Hochrechnung durch neue Messwerte veraltet — nur dann', async () => {
    h.hochrechnungen.mockResolvedValue([{ nachtragLauf: 'alt' }])
    expect((await trageMesswerteNach({ libraryId: 'lib-1', vorschau: false, jetzt: JETZT, leseSeite: seiten([eintrag()]) })).hochrechnungVeraltet).toBe(true)
    // Nichts Neues gespeichert: die Schaetzung bleibt gueltig.
    expect((await trageMesswerteNach({ libraryId: 'lib-1', vorschau: false, jetzt: JETZT, leseSeite: seiten([eintrag({ process_id: 'schon-da' })]) })).hochrechnungVeraltet).toBe(false)
    // Keine Hochrechnung vorhanden: nichts kann veralten.
    h.hochrechnungen.mockResolvedValue([])
    expect((await trageMesswerteNach({ libraryId: 'lib-1', vorschau: false, jetzt: JETZT, leseSeite: seiten([eintrag({ process_id: 'p-neu-2' })]) })).hochrechnungVeraltet).toBe(false)
  })
})
