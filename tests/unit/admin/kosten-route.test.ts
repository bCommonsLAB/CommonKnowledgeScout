/**
 * Wellen K7 und K6: Admin-Routen `/api/admin/kosten` — Gate, Monat, dass eine
 * gescheiterte Library als Zeile mit `fehler` stehen bleibt, und die
 * Datenhaltung: verteilt aus Belegen und Schnappschuss, sonst ein
 * ausdruecklicher Zustand (nie 0), dazu die Gegenprobe fuer Sprachmodelle.
 * Clerk und die Datenbank-Leser sind gemockt; Auswertung, Summe und Verteilung laufen echt.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  auth: vi.fn(), currentUser: vi.fn(), getPreferredUserEmail: vi.fn(),
  listeAlleLibraries: vi.fn(), findeLibraryKurz: vi.fn(), leseErschliessung: vi.fn(), listVerbrauchZeilen: vi.fn(),
  listeBelegeImZeitraum: vi.fn(), leseSchnappschuss: vi.fn(),
}))

vi.mock('@clerk/nextjs/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/auth/user-email', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/auth/user-email')>()),
  getPreferredUserEmail: h.getPreferredUserEmail,
}))
vi.mock('@/lib/debug/logger', () => ({ FileLogger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/admin/alle-libraries', () => ({ listeAlleLibraries: h.listeAlleLibraries, findeLibraryKurz: h.findeLibraryKurz }))
vi.mock('@/lib/repositories/erschliessung-verbrauch-repo', () => ({ leseErschliessungVerbrauchFuerAuswertung: h.leseErschliessung }))
vi.mock('@/lib/db/queries-verbrauch', () => ({ listVerbrauchZeilen: h.listVerbrauchZeilen }))
vi.mock('@/lib/repositories/kostenbelege-repo', () => ({ listeBelegeImZeitraum: h.listeBelegeImZeitraum }))
vi.mock('@/lib/repositories/speicher-schnappschuss-repo', () => ({ leseSchnappschuss: h.leseSchnappschuss }))

import { GET as getDetail } from '@/app/api/admin/kosten/[libraryId]/route'
import { GET } from '@/app/api/admin/kosten/route'
import { begrenztParallel } from '@/lib/admin/kosten-laden'

const ADMIN = 'admin@example.org'
const ocr = {
  jobId: 'j1', schritt: 'extraktion', zeit: '2026-11-30T09:00:00.000Z',
  aufrufe: [{
    prozessId: 'p1', zeit: '2026-11-30T09:00:00.000Z', angabe: true, kostenStatus: 'bekannt', kostenUsd: 0.08, tokens: 0, ausSpeicher: false,
    zeilen: [{ zweck: 'ocr', modell: 'ocr-1', einheit: 'seiten', menge: 80, promptTokens: null, completionTokens: null, kostenUsd: 0.08, gescheitert: false }],
  }],
}

function login(email: string): void {
  h.auth.mockResolvedValue({ userId: 'user-1' })
  h.currentUser.mockResolvedValue({})
  h.getPreferredUserEmail.mockReturnValue(email)
}
const liste = (query = '') => GET(new Request(`http://localhost/api/admin/kosten${query}`))
const detail = (libraryId: string, query = '') => getDetail(new Request(`http://localhost/api/admin/kosten/${libraryId}${query}`), { params: Promise.resolve({ libraryId }) })

/** Ohne Beleg und ohne Schnappschuss: ein Zustand, kein Betrag. */
const KEIN_SCHNAPPSCHUSS = { zustand: 'kein_schnappschuss', betragEur: null, anteil: null, belegtBytes: null, herkunft: null }
const beleg = (ueber: Record<string, unknown>) => ({
  id: 'b1', bezeichnung: 'Datenbank-Anbieter', art: 'datenbank', von: '2026-11-01', bis: '2026-11-30', betragEur: 120, waehrung: 'EUR', verteilung: 'nach_platz',
  stunden: null, stundensatzEur: null, createdAt: '2026-11-02T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z', ...ueber,
})
const zeileLib = (libraryId: string, belegtBytes: number) => ({
  _id: `lauf-1:lib:${libraryId}`, art: 'library', monat: '2026-11', lauf: 'lauf-1', libraryId, label: null,
  dokumente: 10, datenBytes: belegtBytes * 3, speicherBytes: belegtBytes - 100, indexBytes: 100, belegtBytes, sammlungen: [],
})
const SCHNAPPSCHUSS = {
  kopf: {
    _id: 'kopf:2026-11', art: 'kopf', monat: '2026-11', lauf: 'lauf-1', genommenAm: '2026-11-03T04:00:00.000Z', ausloeser: 'automatisch',
    summe: { libraries: 1000, gemeinsam: 300, verwaist: 200, gesamt: 1500 }, libraries: 2, sammlungen: 9, fehler: [], unvollstaendig: false, versuche: 1, mehrfachBeansprucht: [],
  },
  libraries: [zeileLib('lib-a', 750), zeileLib('lib-b', 250)],
  gemeinsam: { _id: 'lauf-1:gemeinsam', art: 'gemeinsam', monat: '2026-11', lauf: 'lauf-1', gemeinsamBytes: 300, verwaistBytes: 200, belegtBytes: 500, gemeinsam: [], verwaist: [] },
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('KS_ADMIN_EMAIL', ADMIN)
  vi.stubEnv('VERBRAUCH_USD_EUR_KURS', '0.5')
  h.listVerbrauchZeilen.mockResolvedValue({ zeilen: [], abgeschnitten: false })
  h.listeBelegeImZeitraum.mockResolvedValue([])
  h.leseSchnappschuss.mockResolvedValue(null)
})
afterEach(() => vi.unstubAllEnvs())

describe('Gate', () => {
  it('antwortet 401 ohne Anmeldung und 403 für Nicht-Admins, ohne etwas zu lesen', async () => {
    h.auth.mockResolvedValue({ userId: null })
    expect((await liste()).status).toBe(401)
    login('jemand@example.org')
    expect((await liste()).status).toBe(403)
    expect((await detail('lib-a')).status).toBe(403)
    expect(h.listeAlleLibraries).not.toHaveBeenCalled()
    expect(h.findeLibraryKurz).not.toHaveBeenCalled()
    expect(h.listeBelegeImZeitraum).not.toHaveBeenCalled()
    expect(h.leseSchnappschuss).not.toHaveBeenCalled()
  })
})

describe('GET /api/admin/kosten', () => {
  beforeEach(() => login(ADMIN))

  it('lehnt einen Monat in falscher Form mit 400 ab', async () => {
    const antwort = await liste('?month=2026-13')
    expect(antwort.status).toBe(400)
    expect(h.listeAlleLibraries).not.toHaveBeenCalled()
  })

  it('liefert je Library Erstellen und Befragen; ohne Beleg und Schnappschuss ist Datenhaltung ein Zustand, kein Betrag', async () => {
    h.listeAlleLibraries.mockResolvedValue([{ libraryId: 'lib-a', label: 'Beispiel A' }, { libraryId: 'lib-b', label: null }])
    h.leseErschliessung.mockImplementation(async (id: string) => ({ eintraege: id === 'lib-a' ? [ocr] : [], abgeschnitten: false }))
    h.listVerbrauchZeilen.mockImplementation(async ({ libraryId }: { libraryId: string }) => ({
      zeilen: libraryId === 'lib-a' ? [{ createdAt: '2026-11-10T08:00:00.000Z', tokenUsage: { totalTokens: 100, cost: 0.02 } }, { createdAt: '2026-11-11T08:00:00.000Z', tokenUsage: { totalTokens: 50 } }] : [],
      abgeschnitten: false,
    }))
    const antwort = await liste('?month=2026-11')
    expect(antwort.status).toBe(200)
    const body = await antwort.json()
    expect(body).toMatchObject({ monat: '2026-11', kostenVerfuegbar: true })
    expect(body.libraries[0]).toEqual({
      libraryId: 'lib-a', label: 'Beispiel A', datenhaltung: KEIN_SCHNAPPSCHUSS,
      // Ohne Nachtrag-Lauf (K5): kein hochgerechneter Betrag (null, nicht 0), alles Gezeigte ist gemessen.
      erstellen: {
        kostenUsd: 0.08, kostenEur: 0.04, kostenStatus: 'bekannt', jobs: 1, ohneAngabe: 0, abgeschnitten: false, von: '2026-11-30T09:00:00.000Z',
        hochgerechnetUsd: null, hochgerechnetEur: null, gemessenAnteil: 1, gemessenAnteilMindestens: false, hochrechnungVom: null,
        // 2.103.0: Energie des Erstellens (80 Seiten je 1,2 Wh), ohne Hochrechnung kein hochgerechneter Teil.
        energieWh: 96, hochgerechnetEnergieWh: null, hochgerechnetEnergieUnvollstaendig: false,
      },
      befragen: { fragen: 2, kostenEur: 0.01, ohnePreis: 1, abgeschnitten: false },
    })
    expect(body.libraries[1].erstellen).toMatchObject({ kostenUsd: null, kostenEur: null, kostenStatus: null, jobs: 0, von: null })
    expect(body.summe).toMatchObject({ erstellen: { kostenUsd: 0.08, kostenEur: 0.04, kostenStatus: 'bekannt', jobs: 1 }, befragen: { fragen: 2, ohnePreis: 1 }, fehler: 0 })
    expect(body.datenhaltung).toEqual({ monat: '2026-11', betragEur: null, belege: 0, schnappschuss: null, verteiltEur: null })
    expect(body.gemeinsam).toBeNull()
    // Gegenprobe: kein Beleg → keine Differenz; gemessen = Fragen 0,01 € + Erstellen im Monat 0,04 €, als Untergrenze (eine Frage ohne Preis).
    expect(body.gegenprobe).toEqual({ monat: '2026-11', belegeEur: null, belege: 0, gemessenEur: 0.05, befragenEur: 0.01, erstellenEur: 0.04, gemessenUntergrenze: true, differenzEur: null, differenzHoechstens: false })
    expect(body.nichtMehrVorhanden).toBeNull()
    expect(h.listeBelegeImZeitraum).toHaveBeenCalledWith('2026-11-01', '2026-11-30')
    expect(h.leseSchnappschuss).toHaveBeenCalledWith('2026-11')
    expect(h.listVerbrauchZeilen).toHaveBeenCalledWith({ libraryId: 'lib-a', von: new Date('2026-11-01T00:00:00.000Z'), bis: new Date('2026-12-01T00:00:00.000Z') })
  })

  it('lässt eine gescheiterte Library als Zeile mit fehler stehen', async () => {
    h.listeAlleLibraries.mockResolvedValue([{ libraryId: 'lib-a', label: 'Beispiel A' }, { libraryId: 'lib-b', label: 'Beispiel B' }])
    h.leseErschliessung.mockImplementation(async (id: string) => {
      if (id === 'lib-b') throw new Error('Sammlung nicht lesbar')
      return { eintraege: [ocr], abgeschnitten: false }
    })
    const body = await (await liste('?month=2026-11')).json()
    expect(body.libraries).toHaveLength(2)
    expect(body.libraries[1]).toEqual({ libraryId: 'lib-b', label: 'Beispiel B', erstellen: null, befragen: null, datenhaltung: KEIN_SCHNAPPSCHUSS, fehler: 'Sammlung nicht lesbar' })
    expect(body.summe).toMatchObject({ fehler: 1, erstellen: { kostenStatus: 'untergrenze', unvollstaendig: true } })
  })

  it('meldet ohne Kurs kostenVerfuegbar false und keine Euro-Beträge', async () => {
    vi.stubEnv('VERBRAUCH_USD_EUR_KURS', '')
    h.listeAlleLibraries.mockResolvedValue([{ libraryId: 'lib-a', label: 'Beispiel A' }])
    h.leseErschliessung.mockResolvedValue({ eintraege: [ocr], abgeschnitten: false })
    const body = await (await liste()).json()
    expect(body.kostenVerfuegbar).toBe(false)
    expect(body.libraries[0].erstellen).toMatchObject({ kostenUsd: 0.08, kostenEur: null })
    expect(body.libraries[0].befragen.kostenEur).toBeNull()
    // Ohne Kurs gibt es kein Gemessenes in Euro und keine Differenz — auch nicht gegen einen Beleg.
    expect(body.gegenprobe).toMatchObject({ gemessenEur: null, differenzEur: null })
  })

  it('verteilt den Monatsbetrag nach belegtem Platz; Sprachmodelle und Arbeit gehen nie hinein (K6)', async () => {
    h.listeAlleLibraries.mockResolvedValue([{ libraryId: 'lib-a', label: 'Beispiel A' }, { libraryId: 'lib-b', label: 'Beispiel B' }, { libraryId: 'lib-neu', label: 'Neu' }])
    h.leseErschliessung.mockImplementation(async (id: string) => ({ eintraege: id === 'lib-a' ? [ocr] : [], abgeschnitten: false }))
    h.leseSchnappschuss.mockResolvedValue(SCHNAPPSCHUSS)
    h.listeBelegeImZeitraum.mockResolvedValue([
      beleg({}),
      beleg({ id: 'b2', bezeichnung: 'Anbieter Sprachmodelle', art: 'sprachmodelle', verteilung: 'nur_abgleich', betragEur: 9 }),
      beleg({ id: 'b3', bezeichnung: 'Betreuung', art: 'arbeit', verteilung: 'nur_intern', betragEur: 600, stunden: 10, stundensatzEur: 60 }),
    ])
    const body = await (await liste('?month=2026-11')).json()
    expect(body.datenhaltung).toMatchObject({ betragEur: 120, belege: 1, verteiltEur: 120, schnappschuss: { genommenAm: '2026-11-03T04:00:00.000Z', unvollstaendig: false, fehler: [], versuche: 1 } })
    expect(body.libraries.map((l: { datenhaltung: unknown }) => l.datenhaltung)).toEqual([
      { zustand: 'verteilt', betragEur: 90, anteil: 0.75, belegtBytes: 750, herkunft: 'verteilt' },
      { zustand: 'verteilt', betragEur: 30, anteil: 0.25, belegtBytes: 250, herkunft: 'verteilt' },
      // Nach dem Schnappschuss angelegt: nicht 0, sondern „nicht im Schnappschuss".
      { zustand: 'nicht_im_schnappschuss', betragEur: null, anteil: null, belegtBytes: null, herkunft: null },
    ])
    expect(body.gemeinsam).toEqual({ belegtBytes: 500, gemeinsamBytes: 300, verwaistBytes: 200 })
    // Rechnung 9 € gegen gemessen 0,04 € (Erstellen im Monat, Kurs 0,5; keine Fragen).
    expect(body.gegenprobe).toEqual({ monat: '2026-11', belegeEur: 9, belege: 1, gemessenEur: 0.04, befragenEur: 0, erstellenEur: 0.04, gemessenUntergrenze: false, differenzEur: 8.96, differenzHoechstens: false })
    // Die Antwort nennt keinen einzelnen Beleg — die stehen nur unter /api/admin/belege.
    expect(JSON.stringify(body)).not.toMatch(/Betreuung|Datenbank-Anbieter|Anbieter Sprachmodelle/)
  })

  it('eine geloeschte Library behaelt ihren Anteil in einer eigenen Zeile — die Zeilen ergeben die Summe (K6-Nachbesserung)', async () => {
    // lib-b steht im Schnappschuss, aber nicht mehr in der Liste der Plattform.
    h.listeAlleLibraries.mockResolvedValue([{ libraryId: 'lib-a', label: 'Beispiel A' }])
    h.leseErschliessung.mockResolvedValue({ eintraege: [], abgeschnitten: false })
    h.leseSchnappschuss.mockResolvedValue(SCHNAPPSCHUSS)
    h.listeBelegeImZeitraum.mockResolvedValue([beleg({ betragEur: 100.01 })])
    const body = await (await liste('?month=2026-11')).json()
    expect(body.nichtMehrVorhanden).toEqual({ libraries: 1, betragEur: 25, belegtBytes: 250 })
    const zeilen = body.libraries.map((l: { datenhaltung: { betragEur: number } }) => l.datenhaltung.betragEur)
    expect(zeilen).toEqual([75.01])
    expect(Math.round((zeilen[0] + body.nichtMehrVorhanden.betragEur) * 100)).toBe(Math.round(body.datenhaltung.verteiltEur * 100))
    expect(body.datenhaltung.verteiltEur).toBe(100.01)
  })

  it('unvollstaendiger Schnappschuss: nichts wird verteilt, die nicht gelesenen Sammlungen stehen in der Antwort (K6-Nachbesserung)', async () => {
    h.listeAlleLibraries.mockResolvedValue([{ libraryId: 'lib-a', label: 'Beispiel A' }, { libraryId: 'lib-b', label: 'Beispiel B' }])
    h.leseErschliessung.mockResolvedValue({ eintraege: [], abgeschnitten: false })
    const fehler = [{ name: 'doc_meta__lib-b', grund: 'Zeitüberschreitung' }]
    h.leseSchnappschuss.mockResolvedValue({ ...SCHNAPPSCHUSS, kopf: { ...SCHNAPPSCHUSS.kopf, fehler, unvollstaendig: true, versuche: 3 }, libraries: [zeileLib('lib-a', 750), { ...zeileLib('lib-b', 0), speicherBytes: 0, indexBytes: 0 }] })
    h.listeBelegeImZeitraum.mockResolvedValue([beleg({})])
    const body = await (await liste('?month=2026-11')).json()
    expect(body.datenhaltung).toMatchObject({ betragEur: 120, verteiltEur: null, schnappschuss: { unvollstaendig: true, fehler, versuche: 3 } })
    expect(body.libraries.map((l: { datenhaltung: { zustand: string; betragEur: number | null } }) => [l.datenhaltung.zustand, l.datenhaltung.betragEur])).toEqual([
      ['schnappschuss_unvollstaendig', null],
      // lib-b steht mit 0 Bytes da, weil ihre Sammlung nicht lesbar war — das wird nicht zu 0 € und nicht zu „nichts belegt".
      ['schnappschuss_unvollstaendig', null],
    ])
  })

  it('Beleg ohne Schnappschuss: der Betrag steht da, verteilt wird nichts', async () => {
    h.listeAlleLibraries.mockResolvedValue([{ libraryId: 'lib-a', label: 'Beispiel A' }])
    h.leseErschliessung.mockResolvedValue({ eintraege: [], abgeschnitten: false })
    h.listeBelegeImZeitraum.mockResolvedValue([beleg({})])
    const body = await (await liste('?month=2026-11')).json()
    expect(body.datenhaltung).toMatchObject({ betragEur: 120, schnappschuss: null, verteiltEur: null })
    expect(body.libraries[0].datenhaltung).toEqual(KEIN_SCHNAPPSCHUSS)
  })
})

describe('GET /api/admin/kosten/[libraryId]', () => {
  beforeEach(() => login(ADMIN))

  it('antwortet 404 für eine unbekannte Library, ohne ihre Sammlung zu lesen', async () => {
    h.findeLibraryKurz.mockResolvedValue(null)
    expect((await detail('lib-x')).status).toBe(404)
    expect(h.leseErschliessung).not.toHaveBeenCalled()
  })

  it('liefert die Schritte mit Euro-Beträgen', async () => {
    h.findeLibraryKurz.mockResolvedValue({ libraryId: 'lib-a', label: 'Beispiel A' })
    h.leseErschliessung.mockResolvedValue({ eintraege: [ocr], abgeschnitten: true })
    const body = await (await detail('lib-a')).json()
    expect(body).toMatchObject({
      libraryId: 'lib-a', label: 'Beispiel A', kostenVerfuegbar: true, abgeschnitten: true,
      von: '2026-11-30T09:00:00.000Z', bis: '2026-11-30T09:00:00.000Z',
      gesamt: { kostenUsd: 0.08, kostenEur: 0.04, kostenStatus: 'bekannt', jobs: 1, aufrufe: 1, gescheitert: 0 },
    })
    expect(body.schritte).toHaveLength(1)
    expect(body.schritte[0]).toMatchObject({ schritt: 'extraktion', seiten: 80, kostenUsd: 0.08, kostenEur: 0.04, jobs: 1, modelle: ['ocr-1'] })
    expect(body.datenhaltung).toMatchObject({ anteil: KEIN_SCHNAPPSCHUSS, monatBetragEur: null, schnappschuss: null })
  })

  it('liefert die Datenhaltung der Library im Monat aus der Adresse; ein falscher Monat ist 400 (K6)', async () => {
    h.findeLibraryKurz.mockResolvedValue({ libraryId: 'lib-b', label: 'Beispiel B' })
    h.leseErschliessung.mockResolvedValue({ eintraege: [], abgeschnitten: false })
    h.leseSchnappschuss.mockResolvedValue(SCHNAPPSCHUSS)
    h.listeBelegeImZeitraum.mockResolvedValue([beleg({})])
    expect((await detail('lib-b', '?month=11-2026')).status).toBe(400)
    const body = await (await detail('lib-b', '?month=2026-11')).json()
    expect(body.datenhaltung).toEqual({
      monat: '2026-11', monatBetragEur: 120,
      anteil: { zustand: 'verteilt', betragEur: 30, anteil: 0.25, belegtBytes: 250, herkunft: 'verteilt' },
      schnappschuss: { genommenAm: '2026-11-03T04:00:00.000Z', dokumente: 10, datenBytes: 750, speicherBytes: 150, indexBytes: 100, belegtBytes: 250, sammlungen: [] },
    })
    expect(h.leseSchnappschuss).toHaveBeenCalledWith('2026-11')
  })

  it('fuehrt die Hochrechnung getrennt, mit Posten, Anteil und Datum (K5)', async () => {
    const hochrechnung = {
      lauf: 'lauf-1', datum: '2026-12-01T08:00:00.000Z', art: 'pdf', einheit: 'seiten', menge: 240, dokumente: 6, preisJeEinheitUsd: 0.001, kostenUsd: 0.24,
      ohneModell: false, stichprobe: { zeilen: 5, jobs: 5, menge: 286, libraries: 3 },
    }
    h.findeLibraryKurz.mockResolvedValue({ libraryId: 'lib-a', label: 'Beispiel A' })
    h.leseErschliessung.mockResolvedValue({
      eintraege: [ocr, { jobId: 'nachtrag:lauf-1:pdf:seiten', schritt: 'extraktion', zeit: hochrechnung.datum, aufrufe: [], herkunft: 'hochgerechnet', hochrechnung }],
      abgeschnitten: false,
    })
    const body = await (await detail('lib-a')).json()
    // Gemessen bleibt 0,08 USD; die Schaetzung steht daneben.
    expect(body).toMatchObject({ hochrechnungVom: '2026-12-01T08:00:00.000Z', von: '2026-11-30T09:00:00.000Z', gesamt: { kostenUsd: 0.08, jobs: 1, hochgerechnetUsd: 0.24, hochgerechnetEur: 0.12, gemessenAnteil: 0.25 } })
    expect(body.schritte[0]).toMatchObject({ schritt: 'extraktion', kostenUsd: 0.08, hochgerechnetUsd: 0.24, hochgerechnetEur: 0.12, hochgerechnetDokumente: 6, posten: [hochrechnung] })
  })
})

describe('begrenztParallel', () => {
  it('hält die Grenze ein und die Reihenfolge der Ergebnisse', async () => {
    let laufend = 0
    let hoechstens = 0
    const ergebnis = await begrenztParallel([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      laufend += 1
      hoechstens = Math.max(hoechstens, laufend)
      await new Promise((fertig) => setTimeout(fertig, 2))
      laufend -= 1
      return n * 2
    })
    expect(ergebnis).toEqual([2, 4, 6, 8, 10, 12, 14])
    expect(hoechstens).toBe(3)
  })
  it('lehnt eine Grenze unter 1 ab', async () => {
    await expect(begrenztParallel([1], 0, async (n) => n)).rejects.toThrow(/grenze/)
  })
})
