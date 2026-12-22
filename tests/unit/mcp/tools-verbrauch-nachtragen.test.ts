/**
 * @fileoverview Tests: MCP-Werkzeug `verbrauch_nachtragen` (Welle K5) und die
 * getrennten Summen von `erschliessung_verbrauch_lesen`.
 *
 * Vorschau ist die Vorgabe, nur der Owner darf, und eine Antwort mischt
 * gemessen und hochgerechnet nie zu einer Zahl ohne Kennzeichnung.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  requireOwner: vi.fn(), requireLibrary: vi.fn(), messwerte: vi.fn(), hochrechnen: vi.fn(), alle: vi.fn(), metrics: vi.fn(), ocr: vi.fn(),
  lesen: vi.fn(), lesenGanz: vi.fn(), darfLesen: vi.fn(), protokoll: vi.fn(),
  registriert: new Map<string, { schema: { description: string }; handler: (args: never) => Promise<unknown> }>(),
}))

vi.mock('@/lib/repositories/aktions-protokoll-repo', () => ({ protokolliereAktion: h.protokoll, MAX_BEGRUENDUNG: 500 }))
vi.mock('@/lib/admin/alle-libraries', () => ({ listeLibraryKennungen: h.alle }))
vi.mock('@/lib/external-jobs/secretary-url', () => ({ resolveLibrarySecretaryConfig: () => ({ override: {}, source: 'env' }) }))
vi.mock('@/lib/repositories/vector-repo', () => ({ getCollectionNameForLibrary: () => 'doc_meta__lib-1' }))
vi.mock('@/lib/secretary/metrics', () => ({ leseSecretaryMesswerte: h.metrics }))
vi.mock('@/lib/verbrauch/nachtrag-messwerte-lauf', () => ({ trageMesswerteNach: h.messwerte }))
vi.mock('@/lib/verbrauch/ocr-preis-korrektur', () => ({ korrigiereOcrPreise: h.ocr, OCR_PREIS_ALT_USD: 0.001, OCR_PREIS_USD: 0.004 }))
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
  lauf: 'lauf-1', datum: '2026-11-30T12:00:00.000Z', summeUsd: 0.1, preise: [], preiseNichtBenutzt: [] as unknown[], gemessenOhneQuelle: { extraktion: 2 },
  abgezogen: null as null | unknown[], umfang: { mindestJobs: 3, eintraegeMitQuelle: 0, eintraegeOhneQuelle: 0, ohneUmfang: {} as Record<string, number>, librariesNichtGezaehlt: 0, ausgeschlossenEingang: 0, transkriptAlterAufbau: 0, indexZeitlimit: { eigene: false, fremde: 0 } },
  posten: [{ schritt: 'extraktion', art: 'pdf', einheit: 'seiten', dokumente: 2, menge: 100, kostenUsd: 0.1, energieWh: 120, ohneModell: false, preis: { schritt: 'extraktion', art: null, einheit: 'seiten', modell: null, preisUsd: 0.001, energieWhJeEinheit: 1.2, stichprobe: STICHPROBE } }] as Array<Record<string, unknown>>,
  ausgelassen: [{ schritt: 'extraktion', art: 'aufnahme', dokumente: 3, grund: 'ohne_stichprobe' }],
  bestand: { quellen: 5, jeArt: { pdf: 2, aufnahme: 3 }, mitTranskript: 5, transformationen: 0, transformationenMitModell: 0, mitTranskriptUmfang: 0, eingangNichtTranskript: 0, transkriptAlterAufbau: 0, ingestiert: 0, ingestiertMitUmfang: 0, mitSeitenzahl: 2, seitenAusTransformation: 0, mitDauer: 0, dauerAusTranskript: 0 },
  dauer: { sekundenJeZeichen: null as number | null, benutzbar: false, mindestJobs: 3, stichprobe: { jobs: 0, sekunden: 0, zeichen: 0, libraries: 0 }, nichtGezaehlt: { ohneQuelle: 0, ohneUmfang: 0, unvollstaendig: 0, mehrfachGemessen: 0 } },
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
  h.alle.mockResolvedValue([{ libraryId: 'lib-2', label: null, vektorSammlung: 'doc_meta__lib-2' }])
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

  it('ocr_preis: Vorschau ist die Vorgabe; nennt Preise und die veraltete Hochrechnung', async () => {
    h.ocr.mockResolvedValue({ korrigiert: 2, seiten: 552, vorherUsd: 0.552, nachherUsd: 2.208, schonRichtig: 0, ohnePreis: 1, abweichend: [], inzwischenGeaendert: 0, hochrechnungVorhanden: true, abgeschnitten: false })
    const a = await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'ocr_preis', begruendung: 'Test' })
    expect(h.ocr).toHaveBeenLastCalledWith(expect.objectContaining({ libraryId: 'lib-1', vorschau: true }))
    expect(a.wert).toMatchObject({ modus: 'ocr_preis', geschrieben: false, preisJeSeiteUsd: { alt: 0.001, neu: 0.004 }, vorherUsd: 0.552, nachherUsd: 2.208 })
    expect((a.wert?.hinweise as string[]).join(' ')).toMatch(/ALLER Libraries/)
    await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'ocr_preis', vorschau: false, begruendung: 'Test' })
    expect(h.ocr).toHaveBeenLastCalledWith(expect.objectContaining({ vorschau: false }))
    expect(h.hochrechnen).not.toHaveBeenCalled()
  })

  it('rechnet mit plattformweiter Stichprobe hoch und nennt Posten, Auslass und was ersetzt wuerde', async () => {
    const a = await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'hochrechnen', begruendung: 'Test' })
    expect(h.hochrechnen).toHaveBeenCalledWith(expect.objectContaining({ libraryId: 'lib-1', libraryKey: 'doc_meta__lib-1', vorschau: true, stichprobeLibraries: ['lib-2', 'lib-1'], indexSammlungen: { 'lib-2': 'doc_meta__lib-2' }, ohneQuelleAbziehen: false }))
    expect(a.wert).toMatchObject({
      modus: 'hochrechnen', vorschau: true, geschrieben: false, herkunft: 'hochgerechnet', waehrung: 'USD', schaetzungUsd: 0.1, schaetzungEnergieWh: 120,
      posten: [{ schritt: 'extraktion', art: 'pdf', dokumente: 2, menge: 100, einheit: 'seiten', preisJeEinheitUsd: 0.001, stichprobe: STICHPROBE, schaetzungUsd: 0.1, ohneModell: false, energieWh: 120, energieWhJeEinheit: 1.2 }],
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

describe('verbrauch_nachtragen: Textumfang, Modell und Abzug (2.102.0)', () => {
  const preisZeichen = { schritt: 'transformation', art: null, einheit: 'zeichen', modell: 'modell-a', preisUsd: 0.0000002, energieWhJeEinheit: 0.0001, stichprobe: { zeilen: 4, jobs: 4, menge: 400000, libraries: 2 } }
  const preisStueck = { schritt: 'transformation', art: null, einheit: 'artefakte', modell: null, preisUsd: 0.02, energieWhJeEinheit: 3, stichprobe: STICHPROBE }
  const MIT_UMFANG = {
    ...HOCHRECHNUNG,
    posten: [
      { schritt: 'transformation', art: null, einheit: 'zeichen', dokumente: 2, menge: 100000, kostenUsd: 0.02, energieWh: 10, ohneModell: false, preis: preisZeichen, modell: 'modell-a', preisJeModell: true, rueckfall: null },
      { schritt: 'transformation', art: null, einheit: 'artefakte', dokumente: 5, menge: 5, kostenUsd: 0.1, energieWh: 15, ohneModell: false, preis: preisStueck, modell: null, preisJeModell: false, rueckfall: 'umfang_unbekannt', abgezogenDokumente: 1 },
    ],
    preiseNichtBenutzt: [{ schritt: 'einbettung', art: null, einheit: 'zeichen', modell: null, preisJeEinheitUsd: 0.0000001, stichprobe: { zeilen: 2, jobs: 2, menge: 9000, libraries: 1 } }],
    bestand: { ...HOCHRECHNUNG.bestand, transformationen: 7, transformationenMitModell: 2 },
    umfang: { ...HOCHRECHNUNG.umfang, eintraegeMitQuelle: 6, eintraegeOhneQuelle: 4, ohneUmfang: { einbettung: 1 }, librariesNichtGezaehlt: 1 },
    gemessenOhneQuelle: { transformation: 1 },
    abgezogen: [{ schritt: 'transformation', gemessenOhneQuelle: 1, vorherDokumente: 8, abgezogenDokumente: 1, nichtAbziehbar: 0, abgezogenUsd: 0.02, anteilig: false }],
  }

  it('reicht ohneQuelleAbziehen nur bei ausdruecklichem true durch und weist es im Modus messwerte ab', async () => {
    await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'hochrechnen', ohneQuelleAbziehen: true, begruendung: 'Test' })
    expect(h.hochrechnen).toHaveBeenLastCalledWith(expect.objectContaining({ ohneQuelleAbziehen: true }))
    expect((await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'messwerte', ohneQuelleAbziehen: true, begruendung: 'Test' })).fehler).toMatch(/nur fuer modus "hochrechnen"/)
    const text = h.registriert.get('verbrauch_nachtragen')?.schema.description ?? ''
    for (const teil of ['ohneQuelleAbziehen', 'einheit "zeichen"', 'llm_model', 'rueckfall', 'modell: null']) expect(text).toContain(teil)
  })

  it('nennt je Posten Einheit, Modell und Grund des Rueckfalls — und was nicht benutzt und was abgezogen wurde', async () => {
    h.hochrechnen.mockResolvedValue(MIT_UMFANG)
    const a = await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'hochrechnen', ohneQuelleAbziehen: true, begruendung: 'Test' })
    const posten = a.wert?.posten as Array<Record<string, unknown>>
    expect(posten[0]).toMatchObject({ einheit: 'zeichen', menge: 100000, dokumente: 2, modell: 'modell-a', preisJeModell: true, rueckfall: null, rueckfallErklaerung: null })
    expect(posten[1]).toMatchObject({ einheit: 'artefakte', modell: null, preisJeModell: false, rueckfall: 'umfang_unbekannt', rueckfallErklaerung: expect.stringContaining('nicht zaehlbar'), abgezogenDokumente: 1 })
    expect(a.wert).toMatchObject({ ohneQuelleAbziehen: true, abgezogen: MIT_UMFANG.abgezogen, umfang: MIT_UMFANG.umfang })
    expect(a.wert?.preiseNichtBenutzt).toEqual([{ ...MIT_UMFANG.preiseNichtBenutzt[0], grund: 'Stichprobe unter 3 Jobs' }])
    expect(a.wert?.einheiten).toMatchObject({ transformation: expect.stringContaining('zeichen'), einbettung: expect.stringContaining('Chunks') })
    const hinweise = (a.wert?.hinweise as string[]).join(' ')
    expect(hinweise).toMatch(/Je Stueck statt je Zeichen bzw\. \(Aufnahme\) je Sekunde gerechnet \(transformation: 5 wegen umfang_unbekannt\)/)
    expect(hinweise).toMatch(/5 von 7 Transformationen nennen kein Modell/)
    expect(hinweise).toMatch(/nicht angenommen/)
    expect(hinweise).toMatch(/ohneQuelleAbziehen — transformation: 1 von 8 Stueck abgezogen/)
    expect(hinweise).toMatch(/1 Preise sind gebildet, aber nicht benutzt/)
    expect(hinweise).toMatch(/In 1 Libraries liess sich der Textumfang nicht zaehlen/)
  })

  it('sagt bei alten Transkripten, Text-Quellen und Zeitlimit, was wirklich der Grund ist', async () => {
    h.hochrechnen.mockResolvedValue({
      ...MIT_UMFANG,
      posten: [{ ...MIT_UMFANG.posten[1], rueckfall: 'transkript_alter_aufbau', abgezogenDokumente: undefined }, { ...MIT_UMFANG.posten[1], rueckfall: 'eingang_nicht_transkript' }, { schritt: 'einbettung', art: null, einheit: 'dokumente', dokumente: 9, menge: 9, kostenUsd: 0.1, energieWh: 27, ohneModell: false, preis: preisStueck, rueckfall: 'umfang_zeitlimit' }],
      bestand: { ...MIT_UMFANG.bestand, eingangNichtTranskript: 4, transkriptAlterAufbau: 3 },
      umfang: { ...MIT_UMFANG.umfang, ohneUmfang: { transformation: 2 }, ausgeschlossenEingang: 5, transkriptAlterAufbau: 2, indexZeitlimit: { eigene: true, fremde: 1 } },
    })
    const a = await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'hochrechnen', begruendung: 'Test' })
    const posten = a.wert?.posten as Array<Record<string, string>>
    // Ein Transkript im alten Aufbau IST am Twin — der Grund sagt das, nicht „kein Transkript".
    expect(posten[0].rueckfallErklaerung).toMatch(/alten, nach Sprache geschluesselten Aufbau.*es ist da/)
    expect(posten[0].rueckfallErklaerung).not.toMatch(/kein Transkript/)
    expect(posten[1].rueckfallErklaerung).toMatch(/Text- und Markdown-Quellen gehen selbst an das Modell, Sammeldateien/)
    expect(posten[2].rueckfallErklaerung).toMatch(/Zeitlimit ueberschritten/)
    const hinweise = (a.wert?.hinweise as string[]).join(' ')
    expect(hinweise).toMatch(/Transkripte im alten, nach Sprache geschluesselten Aufbau \(Stichprobe: 2 Jobs, Bestand: 3 Quellen\): Das Transkript ist da/)
    expect(hinweise).toMatch(/Stichprobe: 5 Jobs ausgeschlossen, Bestand: 4 Quellen je Stueck/)
    expect(hinweise).toMatch(/Index DIESER Library hat das Zeitlimit ueberschritten.*Der Lauf ist trotzdem gerechnet/)
    expect(hinweise).toMatch(/In 1 fremden Libraries hat die Zaehlung der Chunks das Zeitlimit/)
    expect(a.wert?.umfang).toMatchObject({ ausgeschlossenEingang: 5, transkriptAlterAufbau: 2, indexZeitlimit: { eigene: true, fremde: 1 } })
  })

  it('kennzeichnet die aus dem Transkript geschaetzte Dauer am Posten, nennt das Verhaeltnis und seine Grenze (2.107.0)', async () => {
    const jeSekunde = { schritt: 'extraktion', art: null, einheit: 'sekunden', modell: null, preisUsd: 0.0001, energieWhJeEinheit: 0.02, stichprobe: STICHPROBE }
    h.hochrechnen.mockResolvedValue({
      ...HOCHRECHNUNG,
      posten: [
        { schritt: 'extraktion', art: 'aufnahme', einheit: 'sekunden', dokumente: 1, menge: 300, kostenUsd: 0.03, energieWh: 6, ohneModell: false, preis: jeSekunde },
        { schritt: 'extraktion', art: 'aufnahme', einheit: 'sekunden', dokumente: 2, menge: 6120, kostenUsd: 0.612, energieWh: 122.4, ohneModell: false, preis: jeSekunde, mengeAus: 'transkriptlaenge' },
        { schritt: 'extraktion', art: 'aufnahme', einheit: 'dokumente', dokumente: 1, menge: 1, kostenUsd: 0.01, energieWh: 1, ohneModell: false, preis: { ...jeSekunde, art: 'aufnahme', einheit: 'dokumente', preisUsd: 0.01 }, rueckfall: 'ohne_dauerverhaeltnis' },
      ],
      bestand: { ...HOCHRECHNUNG.bestand, mitDauer: 1, dauerAusTranskript: 2 },
      dauer: { sekundenJeZeichen: 0.0612345678901234, benutzbar: true, mindestJobs: 3, stichprobe: { jobs: 3, sekunden: 2400, zeichen: 40000, libraries: 2 }, nichtGezaehlt: { ohneQuelle: 4, ohneUmfang: 1, unvollstaendig: 0, mehrfachGemessen: 0 } },
    })
    const a = await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'hochrechnen', begruendung: 'Test' })
    const posten = a.wert?.posten as Array<Record<string, unknown>>
    expect(posten[0]).not.toHaveProperty('mengeAus')
    expect(posten[1]).toMatchObject({ einheit: 'sekunden', menge: 6120, dokumente: 2, mengeAus: 'transkriptlaenge', preisJeEinheitUsd: 0.0001, energieWhJeEinheit: 0.02, schaetzungUsd: 0.612 })
    expect(posten[2]).toMatchObject({ einheit: 'dokumente', rueckfall: 'ohne_dauerverhaeltnis', rueckfallErklaerung: expect.stringContaining('Sekunden je Zeichen') })
    expect(a.wert?.bestand).toMatchObject({ mitDauer: 1, dauerAusTranskript: 2 })
    expect(a.wert?.sekundenJeZeichen).toEqual({ wert: 0.061234567890, benutzbar: true, mindestJobs: 3, stichprobe: { jobs: 3, sekunden: 2400, zeichen: 40000, libraries: 2 }, nichtGezaehlt: { ohneQuelle: 4, ohneUmfang: 1, unvollstaendig: 0, mehrfachGemessen: 0 } })
    const hinweise = (a.wert?.hinweise as string[]).join(' ')
    expect(hinweise).toMatch(/Bei 2 Aufnahmen steht keine Dauer am Transkript: Sie ist aus der LAENGE DES TRANSKRIPTS geschaetzt/)
    expect(hinweise).toMatch(/Pausen und Musik stehen nicht im Transkript: Die echte Dauer liegt dann HOEHER/)
    expect(hinweise).toMatch(/NICHT in Sekunden je Zeichen eingehen \(ohneQuelle: 4, ohneUmfang: 1, unvollstaendig: 0, mehrfachGemessen: 0\)/)
    expect(hinweise).toMatch(/je Sekunde gerechnet \(extraktion: 1 wegen ohne_dauerverhaeltnis\)/)
    const text = h.registriert.get('verbrauch_nachtragen')?.schema.description ?? ''
    for (const teil of ['mengeAus: "transkriptlaenge"', 'sekundenJeZeichen', 'bestand.dauerAusTranskript', 'ohne_sekundenpreis', 'Pausen und Musik']) expect(text).toContain(teil)
    // Nicht auf die juengste Version festnageln: sie steigt mit jedem Werkzeug (2.108.0/2.114.0 brach sonst hier).
    const [haupt, neben] = TOOLSET_VERSION.split('.').map(Number)
    expect(haupt > 2 || (haupt === 2 && neben >= 107)).toBe(true)
    expect(NEU_IN_VERSION.some((e) => /^2\.107\.0: DAUER DER AUFNAHMEN AUS DER TRANSKRIPTLAENGE/.test(e))).toBe(true)
  })

  it('ohne taugliche Messung: wert null, nicht benutzbar, kein Hinweis auf eine geschaetzte Dauer', async () => {
    const a = await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'hochrechnen', begruendung: 'Test' })
    expect(a.wert?.sekundenJeZeichen).toMatchObject({ wert: null, benutzbar: false, stichprobe: { jobs: 0 } })
    expect((a.wert?.hinweise as string[]).join(' ')).not.toMatch(/LAENGE DES TRANSKRIPTS/)
  })

  it('laesst an Posten ohne Modell am Bestand die Felder weg und sagt ohne Abzug, dass doppelt geschaetzt sein kann', async () => {
    const a = await rufe('verbrauch_nachtragen', { libraryId: 'lib-1', modus: 'hochrechnen', begruendung: 'Test' })
    const posten = (a.wert?.posten as Array<Record<string, unknown>>)[0]
    for (const feld of ['modell', 'preisJeModell', 'rueckfall', 'abgezogenDokumente']) expect(posten).not.toHaveProperty(feld)
    expect(a.wert).toMatchObject({ ohneQuelleAbziehen: false, abgezogen: null })
    expect((a.wert?.hinweise as string[]).join(' ')).toMatch(/ohneQuelleAbziehen: true/)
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
      // 2.103.0: Energie getrennt und zusammen; der aeltere Posten je Seite wird aus der Menge gerechnet (100 Seiten je 1,2 Wh).
      gemessenEnergieWh: 0, hochgerechnetEnergieWh: 120, zusammenUngefaehrEnergieWh: 120, energieUnvollstaendig: false,
    })
    expect(a.wert?.hinweise).toEqual([])
    const eintraege = a.wert?.eintraege as Array<Record<string, unknown>>
    expect(eintraege[0]).toMatchObject({ herkunft: 'gemessen', aufrufe: [{ secretaryProzessId: 'p1' }] })
    expect(eintraege[1]).toMatchObject({ herkunft: 'hochgerechnet', hochrechnung: { ...hochrechnung, energieWh: 120 } })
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
