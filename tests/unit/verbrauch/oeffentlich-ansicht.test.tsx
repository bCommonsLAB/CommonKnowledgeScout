// @vitest-environment jsdom

/**
 * Oeffentliche Verbrauchsseite (Welle K7): Reiter aus der Adresse, alte Links,
 * und die Ehrlichkeitsregeln im Bild — Aufbewahren ohne Zahl, Untergrenze als
 * „mindestens", fehlender Preis nie als 0, Teilbetrag nie als Preis des Archivs.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { NuqsTestingAdapter } from 'nuqs/adapters/testing'
import type { AufbauenAntwort } from '@/lib/verbrauch/oeffentlich-aufbauen'

const h = vi.hoisted(() => ({ aufbauen: null as unknown, fragenKosten: 3.2 as number | null }))

vi.mock('@ks/i18n/react', async () => {
  const { t } = await vi.importActual<typeof import('@ks/i18n')>('@ks/i18n')
  return { useTranslation: () => ({ locale: 'de', t: (key: string, params?: Record<string, string | number>) => t('de', key, params) }) }
})
vi.mock('@/components/library/verbrauch/use-verbrauch', () => {
  const library = { data: { id: 'lib-1', label: 'Testarchiv' }, error: null }
  const summen = () => ({ fragen: 4, neuBerechnet: 4, ausSpeicher: 0, ohnePreis: 0, ohneTokens: 0, tokens: 8000, kostenEur: h.fragenKosten, energieWh: 3.2 })
  return {
    useVerbrauchLibrary: () => library,
    useVerbrauch: () => ({ library, verbrauch: { data: { month: '2026-11', scope: 'all', kostenVerfuegbar: h.fragenKosten !== null, whPro1000Tokens: 0.4, abgeschnitten: false, summen: summen(), eintraege: [] }, error: null } }),
    useAufbauen: () => ({ library, aufbauen: { data: h.aufbauen, error: null } }),
  }
})

import { VerbrauchAnsicht } from '@/components/library/verbrauch/verbrauch-ansicht'

const GEMESSEN: AufbauenAntwort = {
  kostenVerfuegbar: true, abgeschnitten: false, von: '2026-11-30', bis: '2026-12-02', hochrechnungVom: null,
  gesamt: { jobs: 2, aufrufe: 5, ohneAngabe: 0, tokens: 4000, seiten: 80, sekunden: 5400, kostenEur: 12.6, kostenStatus: 'untergrenze', hochgerechnetEur: null, hochgerechnetDokumente: 0, gemessenAnteil: null, gemessenAnteilMindestens: false },
  schritte: [
    { schritt: 'extraktion', jobs: 2, tokens: 0, seiten: 80, sekunden: 5400, kostenEur: 0.072, kostenStatus: 'bekannt', hochgerechnetEur: null, hochgerechnetDokumente: 0, gemessenAnteil: null, gemessenAnteilMindestens: false },
    { schritt: 'transformation', jobs: 1, tokens: 4000, seiten: 0, sekunden: 0, kostenEur: 12.5, kostenStatus: 'untergrenze', hochgerechnetEur: null, hochgerechnetDokumente: 0, gemessenAnteil: null, gemessenAnteilMindestens: false },
    { schritt: 'uebersetzung', jobs: 1, tokens: 900, seiten: 0, sekunden: 0, kostenEur: null, kostenStatus: 'unbekannt', hochgerechnetEur: null, hochgerechnetDokumente: 0, gemessenAnteil: null, gemessenAnteilMindestens: false },
    { schritt: 'nicht_zugeordnet', jobs: 1, tokens: 0, seiten: 0, sekunden: 0, kostenEur: 0, kostenStatus: 'kostenlos', hochgerechnetEur: null, hochgerechnetDokumente: 0, gemessenAnteil: null, gemessenAnteilMindestens: false },
  ],
}
const LEER: AufbauenAntwort = {
  kostenVerfuegbar: true, abgeschnitten: false, von: null, bis: null, hochrechnungVom: null, schritte: [],
  gesamt: { jobs: 0, aufrufe: 0, ohneAngabe: 0, tokens: 0, seiten: 0, sekunden: 0, kostenEur: null, kostenStatus: null, hochgerechnetEur: null, hochgerechnetDokumente: 0, gemessenAnteil: null, gemessenAnteilMindestens: false },
}

function zeige(searchParams: string) {
  return render(<NuqsTestingAdapter searchParams={searchParams}><VerbrauchAnsicht slug="testarchiv" /></NuqsTestingAdapter>)
}
const reiter = (c: HTMLElement) => c.querySelector('[data-verbrauch]')?.getAttribute('data-verbrauch-reiter')
const text = (c: HTMLElement) => (c.textContent ?? '').replace(/\s/g, ' ')

describe('VerbrauchAnsicht', () => {
  beforeEach(() => { h.aufbauen = GEMESSEN; h.fragenKosten = 3.2 })
  afterEach(cleanup)

  it('oeffnet ohne Parameter den Ueberblick, alte Links mit sicht/monat die Fragen', () => {
    expect(reiter(zeige('').container)).toBe('ueberblick')
    cleanup()
    expect(reiter(zeige('?sicht=session').container)).toBe('fragen')
    cleanup()
    expect(reiter(zeige('?monat=2026-10').container)).toBe('fragen')
    cleanup()
    expect(reiter(zeige('?ansicht=aufbauen&sicht=session').container)).toBe('aufbauen')
  })

  it('Ueberblick: Untergrenze als „mindestens", Aufbewahren ohne Zahl, Hinweis auf den Messbeginn', () => {
    const { container } = zeige('')
    const kacheln = [...container.querySelectorAll('[data-verbrauch-kachel]')].map((k) => (k.textContent ?? '').replace(/\s/g, ' '))
    expect(kacheln).toHaveLength(3)
    expect(kacheln[0]).toContain('mindestens 12 €')
    expect(kacheln[0]).toContain('30. November 2026')
    expect(kacheln[1]).toContain('3,20 €')
    expect(kacheln[2]).toContain('–')
    expect(kacheln[2]).toContain('wird noch nicht erfasst')
    expect(kacheln[2]).not.toMatch(/\d/)
    expect(text(container)).toContain('nicht der Preis des ganzen Archivs')
    expect(container.querySelector('[data-verbrauch-vergleich]')).not.toBeNull()
  })

  it('Ueberblick ohne Messwerte: sagt es, zeigt keinen Betrag und keinen Vergleich', () => {
    h.aufbauen = LEER
    const { container } = zeige('')
    expect(screen.getAllByText('Für dieses Archiv ist das Aufbauen noch nicht gemessen.').length).toBeGreaterThan(0)
    expect(container.querySelector('[data-verbrauch-kachel]')?.textContent).not.toMatch(/\d/)
    expect(container.querySelector('[data-verbrauch-vergleich]')).toBeNull()
  })

  it('ohne Kurs: keine Euro-Betraege und kein Vergleich', () => {
    h.aufbauen = { ...GEMESSEN, kostenVerfuegbar: false, gesamt: { ...GEMESSEN.gesamt, kostenEur: null } }
    h.fragenKosten = null
    const { container } = zeige('')
    expect(text(container)).not.toContain('€')
    expect(container.querySelector('[data-verbrauch-vergleich]')).toBeNull()
  })

  it('Aufbauen: Schritte in Alltagssprache, fehlender Preis nie als 0', () => {
    const { container } = zeige('?ansicht=aufbauen')
    const zeile = (schritt: string) => text(container.querySelector(`[data-verbrauch-schritt="${schritt}"]`) as HTMLElement)
    expect(zeile('extraktion')).toBe('Texte und Aufnahmen lesenSeiten: 80 · Aufnahmen: 90 Minuten0,07 €')
    expect(zeile('transformation')).toBe('Zu Seiten aufbereitenTextmenge: rund 4 Tsd. Tokensmindestens 12 €')
    expect(zeile('uebersetzung')).toBe('ÜbersetzenTextmenge: weniger als 1.000 Tokensnoch ohne Preis')
    expect(zeile('nicht_zugeordnet')).toBe('Sonstiges–kostet nichts')
    expect(text(container.querySelector('[data-verbrauch-summe]') as HTMLElement)).toContain('mindestens 12 €')
    expect(text(container)).toContain('„Mindestens“ heißt')
    expect(text(container)).toContain('nicht der Preis des ganzen Archivs')
    expect(text(container)).not.toMatch(/extraktion|transformation|einbettung/)
  })
  it('mit Hochrechnung (K5): Betrag mit ≈, Erklaerung und gemessener Anteil — nie als gemessene Zahl', () => {
    h.aufbauen = {
      ...GEMESSEN, hochrechnungVom: '2026-11-30',
      gesamt: { ...GEMESSEN.gesamt, kostenEur: 2, kostenStatus: 'bekannt', hochgerechnetEur: 38, hochgerechnetDokumente: 120, gemessenAnteil: 0.05, gemessenAnteilMindestens: false },
      schritte: [
        { ...GEMESSEN.schritte[0], hochgerechnetEur: 30, hochgerechnetDokumente: 100, gemessenAnteil: 0.0024, gemessenAnteilMindestens: false },
        { schritt: 'einbettung', jobs: 0, tokens: 0, seiten: 0, sekunden: 0, kostenEur: null, kostenStatus: null, hochgerechnetEur: 8, hochgerechnetDokumente: 20, gemessenAnteil: 0, gemessenAnteilMindestens: false },
      ],
    } satisfies AufbauenAntwort
    const ueberblick = zeige('').container
    const kachel = text(ueberblick.querySelector('[data-verbrauch-kachel]') as HTMLElement)
    expect(kachel).toContain('≈ 40 €')
    expect(kachel).toContain('davon gemessen: 5 %')
    expect(text(ueberblick)).toContain('Zahlen mit ≈ sind geschätzt. Für ältere Dokumente gibt es keine Messwerte; wir rechnen sie aus gemessenen Dokumenten gleicher Art hoch.')
    expect(text(ueberblick)).toContain('Gemessen sind 5 % des Betrags')
    expect(text(ueberblick)).not.toContain('nicht der Preis des ganzen Archivs')
    cleanup()
    const aufbauen = zeige('?ansicht=aufbauen').container
    const zeile = (schritt: string) => text(aufbauen.querySelector(`[data-verbrauch-schritt="${schritt}"]`) as HTMLElement)
    expect(zeile('extraktion')).toContain('≈ 30 €')
    // Ein Schritt, den es nur als Schaetzung gibt, steht da — mit ≈, nicht als „–".
    expect(zeile('einbettung')).toContain('≈ 8,00 €')
    expect(text(aufbauen.querySelector('[data-verbrauch-summe]') as HTMLElement)).toContain('≈ 40 €')
  })

  it('nur Hochrechnung, keine Messwerte: sagt, dass der Betrag vollstaendig geschaetzt ist', () => {
    h.aufbauen = { ...LEER, hochrechnungVom: '2026-11-30', gesamt: { ...LEER.gesamt, hochgerechnetEur: 12.4, hochgerechnetDokumente: 30, gemessenAnteil: 0, gemessenAnteilMindestens: false } } satisfies AufbauenAntwort
    const { container } = zeige('')
    expect(text(container.querySelector('[data-verbrauch-kachel]') as HTMLElement)).toContain('≈ 12 €')
    expect(text(container)).toContain('Der Betrag ist vollständig geschätzt.')
    expect(text(container)).not.toContain('noch nicht gemessen')
  })

  it('mit Hochrechnung und fehlendem Preis am Gemessenen: ≈ bleibt, die Luecke wird gesagt — auch „mindestens N %" und „unvollstaendig"', () => {
    h.aufbauen = {
      ...GEMESSEN, hochrechnungVom: '2026-11-30', abgeschnitten: true,
      gesamt: { ...GEMESSEN.gesamt, kostenEur: 2, kostenStatus: 'untergrenze', hochgerechnetEur: 38, hochgerechnetDokumente: 120, gemessenAnteil: 0.05, gemessenAnteilMindestens: true },
      schritte: [{ schritt: 'uebersetzung', jobs: 1, tokens: 900, seiten: 0, sekunden: 0, kostenEur: null, kostenStatus: 'unbekannt', hochgerechnetEur: 8, hochgerechnetDokumente: 20, gemessenAnteil: null, gemessenAnteilMindestens: false }],
    } satisfies AufbauenAntwort
    const ueberblick = zeige('').container
    const kachel = text(ueberblick.querySelector('[data-verbrauch-kachel]') as HTMLElement)
    expect(kachel).toContain('≈ 40 €')
    expect(kachel).toContain('davon gemessen: mindestens 5 %')
    expect(ueberblick.querySelector('[data-verbrauch-teil-ohne-preis]')).not.toBeNull()
    expect(text(ueberblick)).toContain('Gemessen sind mindestens 5 % des Betrags')
    expect(text(ueberblick)).toContain('Es gibt mehr Messwerte, als hier ausgewertet werden.')
    cleanup()
    const aufbauen = zeige('?ansicht=aufbauen').container
    // Der gemessene Teil ohne Preis steht nicht als 0 in der Zeile: ≈ 8 €, und der Hinweis sagt, was fehlt.
    expect(text(aufbauen.querySelector('[data-verbrauch-schritt="uebersetzung"]') as HTMLElement)).toContain('≈ 8,00 €')
    expect(text(aufbauen)).toContain('Für einen Teil der gemessenen Arbeit liegt noch kein Preis vor.')
  })
})
