/**
 * @fileoverview Tests: MCP-Werkzeug `verbrauch_nachtragen` (Welle K5) und die
 * getrennten Summen von `erschliessung_verbrauch_lesen`.
 *
 * Vorschau ist die Vorgabe, nur der Owner darf, und eine Antwort mischt
 * gemessen und hochgerechnet nie zu einer Zahl ohne Kennzeichnung.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  requireOwner: vi.fn(), requireLibrary: vi.fn(), messwerte: vi.fn(), hochrechnen: vi.fn(), alle: vi.fn(), metrics: vi.fn(),
  lesen: vi.fn(), lesenGanz: vi.fn(), darfLesen: vi.fn(), protokoll: vi.fn(),
  registriert: new Map<string, { schema: { description: string }; handler: (args: never) => Promise<unknown> }>(),
}))

vi.mock('@/lib/repositories/aktions-protokoll-repo', () => ({ protokolliereAktion: h.protokoll, MAX_BEGRUENDUNG: 500 }))
vi.mock('@/lib/admin/alle-libraries', () => ({ listeAlleLibraries: h.alle }))
vi.mock('@/lib/external-jobs/secretary-url', () => ({ resolveLibrarySecretaryConfig: () => ({ override: {}, source: 'env' }) }))
vi.mock('@/lib/repositories/vector-repo', () => ({ getCollectionNameForLibrary: () => 'doc_meta__lib-1' }))
vi.mock('@/lib/secretary/metrics', () => ({ leseSecretaryMesswerte: h.metrics }))
vi.mock('@/lib/verbrauch/nachtrag-messwerte-lauf', () => ({ trageMesswerteNach: h.messwerte }))
vi.mock('@/lib/verbrauch/hochrechnung-lauf', () => ({ rechneAltbestandHoch: h.hochrechnen }))
vi.mock('@/lib/repositories/library-members-repo', () => ({ isModeratorOrOwner: h.darfLesen }))
vi.mock('@/lib/repositories/erschliessung-verbrauch-repo', () => ({ leseErschliessungVerbrauch: h.lesen, leseErschliessungVerbrauchFuerAuswertung: h.lesenGanz }))
vi.mock('@/lib/mcp/tool-shared', async () => {
  const { z } = await import('zod')
  return {
    LIBRARY_ID: z.string(),
    mcpUserEmail: () => 'owner@beispiel.org',
    requireLibrary: h.requireLibrary,
    requireOwner: h.requireOwner,
    jsonResult: (wert: unknown) => ({ ok: true, wert }),
    errorResult: (fehler: unknown) => ({ ok: false, fehler: (fehler as Error).message }),
  }
})

import { TOOL_NAMES, TOOLSET_VERSION, NEU_IN_VERSION } from '@/lib/mcp/tools-info'
import { registerVerbrauchGespeichertTool } from '@/lib/mcp/tools-verbrauch-gespeichert'
import { registerVerbrauchNachtragenTool } from '@/lib/mcp/tools-verbrauch-nachtragen'

const server = {
  registerTool: (name: string, schema: { description: string }, handler: (args: never) => Promise<unknown>) => {
    h.registriert.set(name, { schema, handler })
  },
} as never

interface Antwort { ok: boolean; fehler?: string; wert?: Record<string, unknown> }
function rufe(name: string, args: Record<string, unknown>): Promise<Antwort> {
  const eintrag = h.registriert.get(name)
  if (!eintrag) throw new Error(`${name} nicht registriert`)
  return eintrag.handler(args as never) as Promise<Antwort>
}

const MESSWERTE = { gelesen: 4, gespeichert: 2, schonVorhanden: 1, ohneJob: 1, uebersprungenMedia: 0, unbekannteProzessoren: [{ prozessor: 'booklet', eintraege: 1 }], seitenUnbekannt: 0, ohneZeit: 0, jeSchritt: { transformation: 1, nicht_zugeordnet: 1 }, abgeschnitten: false, fehlerhaft: 0, fehlerhafteEintraege: [] as Array<{ prozessId: string | null; grund: string }>, hochrechnungVeraltet: false }
const STICHPROBE = { zeilen: 5, jobs: 5, menge: 286, libraries: 3 }
const HOCHRECHNUNG = {
  lauf: 'lauf-1', datum: '2026-11-30T12:00:00.000Z', summeUsd: 0.1, preise: [], gemessenOhneQuelle: { extraktion: 2 },
  posten: [{ schritt: 'extraktion', art: 'pdf', einheit: 'seiten', dokumente: 2, menge: 100, kostenUsd: 0.1, ohneModell: false, preis: { schritt: 'extraktion', art: null, einheit: 'seiten', preisUsd: 0.001, stichprobe: STICHPROBE } }],
  ausgelassen: [{ schritt: 'extraktion', art: 'aufnahme', dokumente: 3, grund: 'ohne_stichprobe' }],
  bestand: { quellen: 5, jeArt: { pdf: 2, aufnahme: 3 }, mitTranskript: 5, transformationen: 0, ingestiert: 0, mitSeitenzahl: 2, mitDauer: 0 },
  stichprobe: { libraries: 3, librariesMitMesswerten: 2, eintraege: 12, abgeschnitten: 0, nichtGelesen: 0 },
  vorgaenger: { laeufe: ['alt'], eintraege: 2 }, geschrieben: null as null | { geschrieben: number; ersetzt: number; ersetzteLaeufe: string[] },
}

beforeEach(() => {
  vi.clearAllMocks()
  h.registriert.clear()
  registerVerbrauchNachtragenTool(server)
  registerVerbrauchGespeichertTool(server)
  h.requireOwner.mockResolvedValue(undefined)
  h.requireLibrary.mockResolvedValue({ id: 'lib-1' })
  h.protokoll.mockResolvedValue(undefined)
  h.alle.mockResolvedValue([{ libraryId: 'lib-2', label: null }])
  h.messwerte.mockResolvedValue(MESSWERTE)
  h.hochrechnen.mockResolvedValue(HOCHRECHNUNG)
  h.darfLesen.mockResolvedValue(true)
})

describe('Registrierung', () => {
  it('steht in der Soll-Liste nach erschliessung_verbrauch_lesen, mit Version und Eintrag', () => {
    // Die Version waechst mit spaeteren Aenderungen; geprueft wird, dass sie nicht hinter 2.100.0 liegt.
    const [haupt, neben] = TOOLSET_VERSION.split('.').map(Number)
    expect(haupt > 2 || (haupt === 2 && neben >= 100)).toBe(true)
    expect(TOOL_NAMES.indexOf('verbrauch_nachtragen')).toBe(TOOL_NAMES.indexOf('erschliessung_verbrauch_lesen') + 1)
    expect(NEU_IN_VERSION.some((eintrag) => /^2\.100\.0: .*verbrauch_nachtragen/.test(eintrag))).toBe(true)
  })

  it('sagt in der Beschreibung, was fuer Schaetzungen gilt', () => {
    const text = h.registriert.get('verbrauch_nachtragen')?.schema.description ?? ''
    for (const teil of ['hochgerechnet', '≈', 'NIE zu einem Messwert', 'plattformweit', 'ERST modus "messwerte"', 'vorschau ist die VORGABE']) expect(text).toContain(teil)
  })
})

describe('verbrauch_nachtragen', () => {
  it('ist ohne Angabe eine Vorschau und schreibt nur bei vorschau: false', async () => {
    const vorschau = await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'messwerte', begruendung: 'Test' })
    expect(h.messwerte).toHaveBeenLastCalledWith(expect.objectContaining({ libraryId: 'lib-1', vorschau: true }))
    expect(vorschau.wert).toMatchObject({ modus: 'messwerte', vorschau: true, geschrieben: false, herkunft: 'gemessen', gelesen: 4, gespeichert: 2, schonVorhanden: 1, ohneJob: 1, uebersprungenMedia: 0, unbekannteProzessoren: [{ prozessor: 'booklet', eintraege: 1 }] })
    expect(h.protokoll).toHaveBeenLastCalledWith(expect.objectContaining({ werkzeug: 'verbrauch_nachtragen', modus: 'vorschau', status: 'ok' }))
    // Die Antwort sagt, dass der Secretary Uebersetzung und Transformation nicht trennt.
    expect((vorschau.wert?.hinweise as string[]).join(' ')).toMatch(/Uebersetzungen/)

    await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'messwerte', vorschau: false, von: '2026-11-01', begruendung: 'Test' })
    expect(h.messwerte).toHaveBeenLastCalledWith(expect.objectContaining({ vorschau: false }))
  })

  it('laesst nur den Owner zu und weist von/bis beim Hochrechnen ab', async () => {
    h.requireOwner.mockRejectedValue(new Error('Nur der Owner der Library lib-1 darf das'))
    expect(await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'hochrechnen', begruendung: 'Test' })).toEqual({ ok: false, fehler: 'Nur der Owner der Library lib-1 darf das' })
    expect(h.hochrechnen).not.toHaveBeenCalled()
    h.requireOwner.mockResolvedValue(undefined)
    expect((await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'hochrechnen', von: '2026-11-01', begruendung: 'Test' })).fehler).toMatch(/von\/bis gelten nur/)
    expect((await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'messwerte', von: 'gestern', begruendung: 'Test' })).fehler).toMatch(/kein ISO-8601/)
  })

  it('rechnet mit plattformweiter Stichprobe hoch und nennt Posten, Auslass und was ersetzt wuerde', async () => {
    const a = await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'hochrechnen', begruendung: 'Test' })
    expect(h.hochrechnen).toHaveBeenCalledWith(expect.objectContaining({ libraryId: 'lib-1', libraryKey: 'doc_meta__lib-1', vorschau: true, stichprobeLibraries: ['lib-2', 'lib-1'] }))
    expect(a.wert).toMatchObject({
      modus: 'hochrechnen', vorschau: true, geschrieben: false, herkunft: 'hochgerechnet', waehrung: 'USD', schaetzungUsd: 0.1,
      posten: [{ schritt: 'extraktion', art: 'pdf', dokumente: 2, menge: 100, einheit: 'seiten', preisJeEinheitUsd: 0.001, stichprobe: STICHPROBE, schaetzungUsd: 0.1, ohneModell: false }],
      ausgelassen: [{ schritt: 'extraktion', art: 'aufnahme', dokumente: 3, grund: 'ohne_stichprobe', erklaerung: expect.stringContaining('ohne Stichprobe') }],
      ersetzt: { wuerdeErsetzen: { laeufe: ['alt'], eintraege: 2 } },
    })
    expect((a.wert?.hinweise as string[]).join(' ')).toMatch(/ohne Quell-Kennung \(extraktion: 2\)/)
  })

  it('nennt fehlerhafte Eintraege mit Grund und sagt, wenn die Hochrechnung veraltet ist', async () => {
    h.messwerte.mockResolvedValue({ ...MESSWERTE, fehlerhaft: 1, fehlerhafteEintraege: [{ prozessId: 'p-x', grund: 'ohne Menge' }], hochrechnungVeraltet: true })
    const lauf = await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'messwerte', vorschau: false, begruendung: 'Test' })
    expect(lauf.wert).toMatchObject({ fehlerhaft: 1, fehlerhafteEintraege: [{ prozessId: 'p-x', grund: 'ohne Menge' }], hochrechnungVeraltet: true })
    expect((lauf.wert?.hinweise as string[]).join(' ')).toMatch(/VERALTET.*hochrechnen/)
    expect((lauf.wert?.hinweise as string[]).join(' ')).toMatch(/1 Eintraege stimmen selbst nicht/)
    const vorschau = await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'messwerte', begruendung: 'Test' })
    expect((vorschau.wert?.hinweise as string[]).join(' ')).toMatch(/waere dann veraltet/)
  })

  it('sagt je Schritt, was ein Stueck ist, und meldet nicht lesbare Libraries der Stichprobe', async () => {
    h.hochrechnen.mockResolvedValue({ ...HOCHRECHNUNG, stichprobe: { ...HOCHRECHNUNG.stichprobe, nichtGelesen: 2 } })
    const a = await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'hochrechnen', begruendung: 'Test' })
    expect(a.wert?.einheiten).toMatchObject({ transformation: expect.stringContaining('gelungener Aufruf'), extraktion: expect.stringContaining('ein gemessener Job') })
    expect((a.wert?.hinweise as string[]).join(' ')).toMatch(/2 Libraries liessen sich nicht lesen/)
  })

  it('nennt nach dem Schreiben, was ersetzt wurde', async () => {
    h.hochrechnen.mockResolvedValue({ ...HOCHRECHNUNG, geschrieben: { geschrieben: 1, ersetzt: 2, ersetzteLaeufe: ['alt'] } })
    const a = await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'hochrechnen', vorschau: false, begruendung: 'Test' })
    expect(a.wert).toMatchObject({ geschrieben: true, ersetzt: { neueEintraege: 1, entfernteEintraege: 2, abgeloesteLaeufe: ['alt'] } })
  })
})

describe('erschliessung_verbrauch_lesen mit Hochrechnung', () => {
  const hochrechnung = { lauf: 'lauf-1', datum: '2026-11-30T12:00:00.000Z', art: 'pdf', einheit: 'seiten', menge: 100, dokumente: 2, preisJeEinheitUsd: 0.001, kostenUsd: 0.1, ohneModell: false, stichprobe: STICHPROBE }
  const mess = (kostenUsd: number | null, updatedAt: string) => ({
    jobId: 'job-1', schritt: 'extraktion', sourceItemId: 'item-1', herkunft: 'gemessen', zeit: '2026-11-30T09:00:00.000Z', updatedAt,
    aufrufe: [{ prozessId: 'p1', zeit: '2026-11-30T09:00:00.000Z', angabe: true, kostenStatus: kostenUsd === null ? 'unbekannt' : 'bekannt', kostenUsd, tokens: 0, ausSpeicher: false, zeilen: [] }],
  })
  const schaetzung = { jobId: 'nachtrag:lauf-1:pdf:seiten', schritt: 'extraktion', sourceItemId: null, herkunft: 'hochgerechnet', zeit: hochrechnung.datum, updatedAt: hochrechnung.datum, aufrufe: [], hochrechnung }

  it('zeigt den Block hochrechnung und trennt die Summen', async () => {
    h.lesen.mockResolvedValue([mess(0.3, '2026-11-30T09:00:00.000Z'), schaetzung])
    h.lesenGanz.mockResolvedValue({ eintraege: [mess(0.3, '2026-11-30T09:00:00.000Z'), schaetzung], abgeschnitten: false })
    const a = await rufe('erschliessung_verbrauch_lesen', { libraryId: 'lib-1' })
    expect(a.wert?.summe).toMatchObject({ aufrufe: 1, kostenUsd: 0.3 })
    expect(a.wert?.summen).toEqual({
      bereich: 'ganze_library', gemessenUsd: 0.3, gemessenKostenStatus: 'bekannt', hochgerechnetUsd: 0.1, hochgerechnetDokumente: 2, zusammenUngefaehrUsd: 0.4,
      gemessenAnteil: 0.75, gemessenAnteilMindestens: false, hochrechnungVom: '2026-11-30T12:00:00.000Z', unvollstaendig: false,
    })
    expect(a.wert?.hinweise).toEqual([])
    const eintraege = a.wert?.eintraege as Array<Record<string, unknown>>
    expect(eintraege[0]).toMatchObject({ herkunft: 'gemessen', aufrufe: [{ secretaryProzessId: 'p1' }] })
    expect(eintraege[1]).toMatchObject({ herkunft: 'hochgerechnet', hochrechnung })
    expect(eintraege[1]).not.toHaveProperty('aufrufe')
  })

  it('nimmt die Summen aus der ganzen Library, nicht aus dem Fenster — die Schaetzung fehlt nie', async () => {
    // Das Fenster (Filter auf einen Job) enthaelt die Schaetzung nicht.
    h.lesen.mockResolvedValue([mess(0.3, '2026-11-30T09:00:00.000Z')])
    h.lesenGanz.mockResolvedValue({ eintraege: [mess(0.3, '2026-11-30T09:00:00.000Z'), schaetzung], abgeschnitten: true })
    const a = await rufe('erschliessung_verbrauch_lesen', { libraryId: 'lib-1', jobId: 'job-1' })
    expect(h.lesenGanz).toHaveBeenCalledWith('lib-1')
    expect(a.wert?.eintraege).toHaveLength(1)
    expect(a.wert?.summen).toMatchObject({ bereich: 'ganze_library', hochgerechnetUsd: 0.1, zusammenUngefaehrUsd: 0.4, unvollstaendig: true })
    expect((a.wert?.hinweise as string[])[0]).toMatch(/summen gilt fuer die ganze Library/)
  })

  it('addiert einen gemessenen Teil ohne Preis nicht als 0 und sagt, wenn die Schaetzung veraltet ist', async () => {
    const neuer = mess(null, '2026-12-02T08:00:00.000Z')
    h.lesen.mockResolvedValue([neuer, schaetzung])
    h.lesenGanz.mockResolvedValue({ eintraege: [neuer, schaetzung], abgeschnitten: false })
    const a = await rufe('erschliessung_verbrauch_lesen', { libraryId: 'lib-1' })
    expect(a.wert?.summen).toMatchObject({ gemessenUsd: null, gemessenKostenStatus: 'unbekannt', hochgerechnetUsd: 0.1, zusammenUngefaehrUsd: null, gemessenAnteil: null })
    expect((a.wert?.hinweise as string[]).join(' ')).toMatch(/Schaetzung ist veraltet.*hochrechnen/)
  })
})
