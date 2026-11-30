/**
 * Welle K4: Verbrauch der Erschliessung — Block `usage` lesen, summieren,
 * Quell-Kennung kodieren, je Job und Schritt erfassen.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { speichern } = vi.hoisted(() => ({ speichern: vi.fn(async (..._args: unknown[]) => 'gespeichert' as const) }))
vi.mock('@/lib/repositories/erschliessung-verbrauch-repo', () => ({ speichereVerbrauchAufruf: speichern }))

import { aufrufAusSecretary, aufrufOhneAngabe, summiereAufrufe } from '@/lib/verbrauch/erschliessung-typen'
import {
  erfasseVerbrauch, erfasseVerbrauchAusAntwort, kennungenAusKopfzeilen, mitVerbrauchsSchritt,
} from '@/lib/verbrauch/erschliessung-erfassen'
import { dekodiereQuellKennung, kodiereQuellKennung, korrelationsHeader } from '@/lib/secretary/korrelation'

const ZEIT = '2026-11-29T12:00:00.000Z'

function usage(ueber: Record<string, unknown> = {}) {
  return {
    total_tokens: 100, prompt_tokens: 80, completion_tokens: 20, cost: 0.022, cost_currency: 'USD',
    cost_status: 'known', cost_incomplete: false, from_cache: false, process_id: 'proc-1',
    requests: [
      { purpose: 'template_transform', model: 'm1', unit: 'tokens', tokens: 100, prompt_tokens: 80, completion_tokens: 20, cost: 0.01 },
      { purpose: 'mistral_ocr', model: 'ocr', unit: 'pages', tokens: 0, prompt_tokens: null, completion_tokens: null, pages: 12, cost: 0.012 },
    ],
    ...ueber,
  }
}

describe('Block usage des Secretary lesen', () => {
  it('uebernimmt Zeilen mit Einheit und Menge', () => {
    const a = aufrufAusSecretary({ usage: usage() }, ZEIT)
    expect(a).toMatchObject({ prozessId: 'proc-1', angabe: true, kostenStatus: 'bekannt', kostenUsd: 0.022, ausSpeicher: false })
    expect(a?.zeilen.map((z) => [z.einheit, z.menge])).toEqual([['tokens', 100], ['seiten', 12]])
  })

  it('liefert null ohne Block und wirft bei unerwartetem Aufbau', () => {
    expect(aufrufAusSecretary({ status: 'success' }, ZEIT)).toBeNull()
    // Flacher Block der Chat-Route vor Welle K3: kein Fehler, sondern „ohne Angabe".
    expect(aufrufAusSecretary({ usage: { total_tokens: 5, cost: null } }, ZEIT)).toBeNull()
    expect(() => aufrufAusSecretary({ usage: { process_id: 'p', total_tokens: 5 } }, ZEIT)).toThrow(/nicht den erwarteten Aufbau/)
    expect(() => aufrufAusSecretary({ usage: usage({ cost_status: 'geschaetzt' }) }, ZEIT)).toThrow()
  })

  it('kennt kostenlos und aus_speicher', () => {
    expect(aufrufAusSecretary({ usage: usage({ cost_status: 'free', cost: 0, requests: [] }) }, ZEIT)?.kostenStatus).toBe('kostenlos')
    expect(aufrufAusSecretary({ usage: usage({ cost_status: 'cache', cost: 0, from_cache: true, requests: [] }) }, ZEIT)?.kostenStatus).toBe('aus_speicher')
  })
})

describe('Summen', () => {
  const bekannt = aufrufAusSecretary({ usage: usage() }, ZEIT)!
  const frei = aufrufAusSecretary({ usage: usage({ cost_status: 'free', cost: 0, requests: [], process_id: 'p2' }) }, ZEIT)!
  const unbekannt = aufrufAusSecretary({ usage: usage({ cost_status: 'unknown', cost: null, process_id: 'p3' }) }, ZEIT)!

  it('zaehlt Mengen je Einheit und nennt die Modelle', () => {
    expect(summiereAufrufe([bekannt, frei])).toMatchObject({
      aufrufe: 2, ohneAngabe: 0, tokens: 100, seiten: 12, sekunden: 0, kostenUsd: 0.022, kostenStatus: 'bekannt', modelle: ['m1', 'ocr'],
    })
  })

  it('macht aus fehlendem Preis oder fehlender Angabe eine Untergrenze, nie eine volle Summe', () => {
    expect(summiereAufrufe([bekannt, unbekannt])).toMatchObject({ kostenStatus: 'untergrenze', kostenUsd: 0.022 })
    expect(summiereAufrufe([bekannt, aufrufOhneAngabe('x', ZEIT)])).toMatchObject({ kostenStatus: 'untergrenze', ohneAngabe: 1 })
  })

  it('nennt keinen Betrag, wenn kein Preis bekannt ist', () => {
    expect(summiereAufrufe([aufrufOhneAngabe('x', ZEIT)])).toMatchObject({ kostenStatus: 'unbekannt', kostenUsd: null })
    expect(summiereAufrufe([frei, unbekannt])).toMatchObject({ kostenStatus: 'unbekannt', kostenUsd: null })
    expect(summiereAufrufe([frei])).toMatchObject({ kostenStatus: 'kostenlos', kostenUsd: 0 })
    expect(summiereAufrufe([])).toMatchObject({ kostenStatus: null, kostenUsd: null })
  })
})

describe('Kennung der Quelldatei', () => {
  it('laesst taugliche Kennungen unveraendert und kodiert die uebrigen umkehrbar', () => {
    expect(kodiereQuellKennung('item-9')).toBe('item-9')
    const pfad = 'T3JkbmVyL0RhdGVpIG1pdCDDnC5wZGY='
    const kodiert = kodiereQuellKennung(pfad)
    expect(kodiert).toMatch(/^b64u:[A-Za-z0-9_-]+$/)
    expect(dekodiereQuellKennung(kodiert)).toEqual({ id: pfad, umkehrbar: true })
    expect(dekodiereQuellKennung(kodiereQuellKennung('b64u:schon'))).toEqual({ id: 'b64u:schon', umkehrbar: true })
  })

  it('nimmt fuer sehr lange Ids einen stabilen Hash', () => {
    const lang = 'a/'.repeat(400)
    const kodiert = kodiereQuellKennung(lang)
    expect(kodiert).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(kodiereQuellKennung(lang)).toBe(kodiert)
    expect(dekodiereQuellKennung(kodiert).umkehrbar).toBe(false)
  })

  it('sendet die Kopfzeile statt sie wegzulassen', () => {
    const kopf = korrelationsHeader({ libraryId: 'lib-1', jobId: 'job-1', sourceItemId: 'Ordner/Datei+1=' })
    expect(kopf['X-Source-Item-Id']).toMatch(/^b64u:/)
    expect(kennungenAusKopfzeilen(kopf)).toEqual({ libraryId: 'lib-1', jobId: 'job-1', sourceItemId: 'Ordner/Datei+1=' })
  })
})

describe('Erfassen je Job und Schritt', () => {
  const kopf = { 'X-Library-Id': 'lib-1', 'X-Job-Id': 'job-1' }
  const antwort = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

  beforeEach(() => speichern.mockClear())

  it('speichert nur Aufrufe, die zu einem Job gehoeren', async () => {
    expect(kennungenAusKopfzeilen({ 'X-Library-Id': 'lib-1', 'X-Query-Id': 'q' })).toBeNull()
    await erfasseVerbrauchAusAntwort(antwort({ usage: usage() }), { 'X-Library-Id': 'lib-1' }, 'transformation')
    expect(speichern).not.toHaveBeenCalled()
  })

  it('legt den Block unter dem Standard-Schritt ab und laesst die Antwort lesbar', async () => {
    const res = antwort({ usage: usage(), data: { x: 1 } })
    await erfasseVerbrauchAusAntwort(res, kopf, 'transformation')
    expect(speichern).toHaveBeenCalledWith(
      { libraryId: 'lib-1', jobId: 'job-1', sourceItemId: null, schritt: 'transformation' },
      expect.objectContaining({ prozessId: 'proc-1', kostenUsd: 0.022 }),
    )
    expect(await res.json()).toMatchObject({ data: { x: 1 } })
  })

  it('nimmt den Schritt aus mitVerbrauchsSchritt', async () => {
    await mitVerbrauchsSchritt('uebersetzung', () => erfasseVerbrauchAusAntwort(antwort({ usage: usage() }), kopf, 'transformation'))
    expect(speichern.mock.calls[0][0]).toMatchObject({ schritt: 'uebersetzung' })
  })

  it('erfasst auch Fehlerantworten: ein gescheiterter Aufruf hat gekostet', async () => {
    await erfasseVerbrauchAusAntwort(antwort({ status: 'error', usage: usage() }, 400), kopf, 'transformation')
    expect(speichern).toHaveBeenCalledTimes(1)
  })

  it('schreibt ohne Block einen Eintrag ohne Angabe, keinen Schaetzwert', async () => {
    await erfasseVerbrauch({ libraryId: 'lib-1', jobId: 'job-1', sourceItemId: null }, { phase: 'completed' }, 'extraktion')
    expect(speichern.mock.calls[0][1]).toMatchObject({ angabe: false, kostenUsd: null, tokens: null, kostenStatus: null })
  })

  it('haelt die Erschliessung nicht an, wenn das Speichern scheitert', async () => {
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    speichern.mockRejectedValueOnce(new Error('Mongo nicht erreichbar'))
    await expect(erfasseVerbrauchAusAntwort(antwort({ usage: usage() }), kopf, 'einbettung')).resolves.toBeUndefined()
    expect(fehler).toHaveBeenCalledWith(expect.stringContaining('job-1'), 'Mongo nicht erreichbar')
    fehler.mockRestore()
  })

  it('liest Binaer-Antworten nicht', async () => {
    await erfasseVerbrauchAusAntwort(new Response('abc', { headers: { 'content-type': 'audio/mpeg' } }), kopf, 'extraktion')
    expect(speichern).not.toHaveBeenCalled()
  })
})
