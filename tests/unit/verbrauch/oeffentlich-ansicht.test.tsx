// @vitest-environment jsdom

/**
 * Oeffentliche Verbrauchsseite (Wellen K7 und K6): Reiter aus der Adresse, alte
 * Links, und die Ehrlichkeitsregeln im Bild — Aufbewahren nur mit Beleg und
 * Messung (sonst der Zustand, keine Zahl), Untergrenze als „mindestens",
 * fehlender Preis nie als 0, Teilbetrag nie als Preis des Archivs, und der
 * Jahresvergleich macht aus einem Monat nie zwoelf.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { NuqsTestingAdapter } from 'nuqs/adapters/testing'
import type { AufbauenAntwort } from '@/lib/verbrauch/oeffentlich-aufbauen'
import type { AufbewahrenAntwort } from '@/lib/verbrauch/oeffentlich-aufbewahren'

const h = vi.hoisted(() => ({ aufbauen: null as unknown, aufbewahren: null as unknown, fragenKosten: 3.2 as number | null }))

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
    useAufbewahren: () => ({ library, aufbewahren: { data: h.aufbewahren, error: null } }),
  }
})

import { VerbrauchAnsicht } from '@/components/library/verbrauch/verbrauch-ansicht'

/** Ohne Hochrechnung in Seiten, Sekunden oder Zeichen. */
const KEINE_MENGE = { seiten: 0, sekunden: 0, zeichen: 0 }
const GEMESSEN: AufbauenAntwort = {
  kostenVerfuegbar: true, abgeschnitten: false, von: '2026-11-30', bis: '2026-12-02', hochrechnungVom: null,
  gesamt: { jobs: 2, quellen: 2, aufrufe: 5, ohneAngabe: 0, tokens: 4000, seiten: 80, sekunden: 5400, kostenEur: 12.6, kostenStatus: 'untergrenze', hochgerechnetEur: null, hochgerechnetDokumente: 0, hochgerechnetMenge: KEINE_MENGE, gemessenAnteil: null, gemessenAnteilMindestens: false, energieWh: null, hochgerechnetEnergieWh: null, energieUnvollstaendig: false },
  schritte: [
    { schritt: 'extraktion', jobs: 2, quellen: 2, tokens: 0, seiten: 80, sekunden: 5400, kostenEur: 0.072, kostenStatus: 'bekannt', hochgerechnetEur: null, hochgerechnetDokumente: 0, hochgerechnetMenge: KEINE_MENGE, gemessenAnteil: null, gemessenAnteilMindestens: false, energieWh: null, hochgerechnetEnergieWh: null, energieUnvollstaendig: false },
    { schritt: 'transformation', jobs: 1, quellen: 1, tokens: 4000, seiten: 0, sekunden: 0, kostenEur: 12.5, kostenStatus: 'untergrenze', hochgerechnetEur: null, hochgerechnetDokumente: 0, hochgerechnetMenge: KEINE_MENGE, gemessenAnteil: null, gemessenAnteilMindestens: false, energieWh: null, hochgerechnetEnergieWh: null, energieUnvollstaendig: false },
    { schritt: 'uebersetzung', jobs: 1, quellen: 1, tokens: 900, seiten: 0, sekunden: 0, kostenEur: null, kostenStatus: 'unbekannt', hochgerechnetEur: null, hochgerechnetDokumente: 0, hochgerechnetMenge: KEINE_MENGE, gemessenAnteil: null, gemessenAnteilMindestens: false, energieWh: null, hochgerechnetEnergieWh: null, energieUnvollstaendig: false },
    { schritt: 'nicht_zugeordnet', jobs: 1, quellen: 1, tokens: 0, seiten: 0, sekunden: 0, kostenEur: 0, kostenStatus: 'kostenlos', hochgerechnetEur: null, hochgerechnetDokumente: 0, hochgerechnetMenge: KEINE_MENGE, gemessenAnteil: null, gemessenAnteilMindestens: false, energieWh: null, hochgerechnetEnergieWh: null, energieUnvollstaendig: false },
  ],
}
const LEER: AufbauenAntwort = {
  kostenVerfuegbar: true, abgeschnitten: false, von: null, bis: null, hochrechnungVom: null, schritte: [],
  gesamt: { jobs: 0, quellen: 0, aufrufe: 0, ohneAngabe: 0, tokens: 0, seiten: 0, sekunden: 0, kostenEur: null, kostenStatus: null, hochgerechnetEur: null, hochgerechnetDokumente: 0, hochgerechnetMenge: KEINE_MENGE, gemessenAnteil: null, gemessenAnteilMindestens: false, energieWh: null, hochgerechnetEnergieWh: null, energieUnvollstaendig: false },
}

const jahr = (monateBekannt: number, betragEur: number | null, fragenEur: number | null = 38.4): AufbewahrenAntwort['jahr'] => ({
  von: '2025-12', bis: '2026-11', aufbewahren: { monateBekannt, betragEur },
  fragen: { kostenEur: fragenEur, kostenStatus: fragenEur === null ? null : 'bekannt', abgeschnitten: false },
})
const KEIN_BELEG: AufbewahrenAntwort = { monat: '2026-11', zustand: 'kein_beleg', betragEur: null, jahr: jahr(0, null, null) }

function zeige(searchParams: string) {
  return render(<NuqsTestingAdapter searchParams={searchParams}><VerbrauchAnsicht quelle={{ art: 'slug', slug: 'testarchiv' }} /></NuqsTestingAdapter>)
}
const reiter = (c: HTMLElement) => c.querySelector('[data-verbrauch]')?.getAttribute('data-verbrauch-reiter')
const text = (c: HTMLElement) => (c.textContent ?? '').replace(/\s/g, ' ')

describe('VerbrauchAnsicht', () => {
  beforeEach(() => { h.aufbauen = GEMESSEN; h.aufbewahren = KEIN_BELEG; h.fragenKosten = 3.2 })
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

  it('Ueberblick: Untergrenze als „mindestens", Aufbewahren ohne Beleg ohne Zahl, Hinweis auf den Messbeginn', () => {
    const { container } = zeige('')
    const kacheln = [...container.querySelectorAll('[data-verbrauch-kachel]')].map((k) => (k.textContent ?? '').replace(/\s/g, ' '))
    expect(kacheln).toHaveLength(3)
    expect(kacheln[0]).toContain('mindestens 12 €')
    expect(kacheln[0]).toContain('30. November 2026')
    expect(kacheln[1]).toContain('3,20 €')
    expect(kacheln[2]).toContain('–')
    expect(kacheln[2]).toContain('für diesen Monat liegt noch kein Beleg vor')
    expect(kacheln[2]).not.toMatch(/\d|€/)
    expect(text(container)).toContain('nicht der Preis des ganzen Archivs')
    expect(container.querySelector('[data-verbrauch-vergleich]')).not.toBeNull()
  })

  it('Energie neben dem Betrag des Aufbauens (2.103.0): Kachel mit Alltagsvergleich, Tabelle je Zeile und zusammen, Aufbewahren ohne Angabe', () => {
    h.aufbauen = {
      ...GEMESSEN, hochrechnungVom: '2026-11-30',
      gesamt: { ...GEMESSEN.gesamt, energieWh: 138, hochgerechnetEnergieWh: 31000, energieUnvollstaendig: false },
      schritte: [
        { ...GEMESSEN.schritte[0], energieWh: 136.4, hochgerechnetEnergieWh: 31000 },
        { ...GEMESSEN.schritte[1], energieWh: 1.6, energieUnvollstaendig: true },
        { ...GEMESSEN.schritte[2], energieUnvollstaendig: true },
      ],
    }
    const ueberblick = zeige('').container
    const kacheln = [...ueberblick.querySelectorAll('[data-verbrauch-kachel]')].map((k) => text(k as HTMLElement))
    // 31,138 kWh bei 15 kWh je 100 km: rund 208 km.
    expect(kacheln[0]).toContain('Energie: ≈ 31 kWh · obere Grenze · etwa 208 km mit einem Elektroauto')
    // Speichern hat keine Energieangabe — das steht da, keine 0.
    expect(kacheln[2]).toContain('Energie: keine Angabe')
    expect(kacheln[2]).not.toMatch(/Wh/)
    expect(text(ueberblick.querySelector('[data-verbrauch-energie-erklaerung]') as HTMLElement)).toMatch(/obere[nr]? Grenze.*0,4 Wattstunden je 1\.000 Tokens.*je 1,2 Wattstunden.*Annahme.*Speichern.*nicht enthalten/)
    cleanup()
    const aufbauen = zeige('?ansicht=aufbauen').container
    const energie = (schritt: string) => text(aufbauen.querySelector(`[data-verbrauch-schritt="${schritt}"] [data-verbrauch-energie]`) as HTMLElement)
    expect(energie('extraktion')).toBe('≈ 31 kWh')
    expect(energie('transformation')).toBe('mindestens ≈ 2 Wh')
    // Gar keine Angabe: benannt, nie 0 Wh.
    expect(energie('uebersetzung')).toBe('Energie ohne Angabe')
    expect(text(aufbauen.querySelector('[data-verbrauch-summe] [data-verbrauch-energie]') as HTMLElement)).toBe('≈ 31 kWh')
  })

  it('Aufbewahren (K6): mit Beleg und Messung ein gerundeter Betrag mit ≈; ohne Messung „noch nicht gemessen"', () => {
    h.aufbewahren = { monat: '2026-11', zustand: 'verteilt', betragEur: 3.46, jahr: jahr(1, 3.46) } satisfies AufbewahrenAntwort
    const kachel = (c: HTMLElement) => text(c.querySelectorAll('[data-verbrauch-kachel]')[2] as HTMLElement)
    const mit = kachel(zeige('').container)
    expect(mit).toContain('≈ 3,46 €')
    expect(mit).toContain('verteilt nach belegtem Platz')
    cleanup()
    // Eine Library ohne Daten: eigener Text, kein „≈ 0,00 €".
    h.aufbewahren = { ...KEIN_BELEG, zustand: 'nichts_belegt' } satisfies AufbewahrenAntwort
    const leer = kachel(zeige('').container)
    expect(leer).toContain('in diesem Monat ist noch nichts gespeichert')
    expect(leer).not.toMatch(/\d|€/)
    cleanup()
    // Ein unvollstaendiger Schnappschuss heisst fuer Besucher dasselbe wie „nicht gemessen".
    for (const zustand of ['kein_schnappschuss', 'schnappschuss_unvollstaendig', 'nicht_im_schnappschuss'] as const) {
      h.aufbewahren = { ...KEIN_BELEG, zustand } satisfies AufbewahrenAntwort
      const ohne = kachel(zeige('').container)
      expect(ohne).toContain('noch nicht gemessen')
      expect(ohne).not.toMatch(/\d|€/)
      cleanup()
    }
  })

  it('Ein Jahr im Vergleich (K6): ein bekannter Monat wird nicht auf zwoelf hochgerechnet — die Seite sagt, was fehlt', () => {
    h.aufbewahren = { monat: '2026-11', zustand: 'verteilt', betragEur: 3.46, jahr: jahr(1, 3.46) } satisfies AufbewahrenAntwort
    const { container } = zeige('')
    const kasten = container.querySelector('[data-verbrauch-jahr]') as HTMLElement
    expect(kasten.getAttribute('data-verbrauch-jahr')).toBe('unvollstaendig')
    expect(text(kasten)).toContain('Aufbewahren · 1 von 12 Monaten≈ 3,46 €')
    expect(text(kasten)).toContain('Das Aufbewahren ist erst für 1 von 12 Monaten bekannt. Die übrigen Monate werden nicht hochgerechnet.')
    expect(text(kasten)).not.toContain('41,52')
    expect(text(kasten)).not.toContain('Aufbewahren · 12 Monate')
    // Ohne vollstaendiges Jahr bleibt der Vergleich der beiden Monatswerte stehen.
    expect(container.querySelector('[data-verbrauch-vergleich]')).not.toBeNull()
  })

  it('Ein Jahr im Vergleich (K6): mit allen drei Teilen drei Balken, und der Monatsvergleich entfaellt', () => {
    h.aufbewahren = { monat: '2026-11', zustand: 'verteilt', betragEur: 3.46, jahr: jahr(12, 41.5) } satisfies AufbewahrenAntwort
    const { container } = zeige('')
    const kasten = container.querySelector('[data-verbrauch-jahr]') as HTMLElement
    expect(kasten.getAttribute('data-verbrauch-jahr')).toBe('vollstaendig')
    expect(text(kasten)).toContain('Aufbauen · einmaligmindestens 12 €')
    expect(text(kasten)).toContain('Fragen · 12 Monate38 €')
    expect(text(kasten)).toContain('Aufbewahren · 12 Monate≈ 42 €')
    expect(kasten.querySelector('[data-verbrauch-jahr-fehlt]')).toBeNull()
    expect(kasten.querySelectorAll('[style*="width"]')).toHaveLength(3)
    expect(container.querySelector('[data-verbrauch-vergleich]')).toBeNull()
  })

  it('Ein Jahr im Vergleich (K6): ohne jeden Betrag nennt der Kasten alle drei Luecken und keine Zahl', () => {
    h.aufbauen = LEER
    const kasten = zeige('').container.querySelector('[data-verbrauch-jahr]') as HTMLElement
    expect(text(kasten)).toContain('Für das Aufbauen liegt noch kein Betrag vor.')
    expect(text(kasten)).toContain('Für die Fragen der zwölf Monate liegt noch kein Betrag vor.')
    expect(text(kasten)).toContain('Für das Aufbewahren liegt in den zwölf Monaten noch kein Betrag vor.')
    expect(text(kasten)).not.toContain('€')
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
    // Seit 2.102.0 steht die Stueckzahl voran: gemessen zaehlen Quelldateien, nicht Laeufe.
    expect(zeile('extraktion')).toBe('Texte und Aufnahmen lesenDokumente: 2 · Seiten: 80 · Aufnahmen: 90 Minuten0,07 €')
    // Transformation: gemessen sind Quelldateien, geschaetzt wuerden Artefakte — getrennt benannt, nie addiert.
    expect(zeile('transformation')).toBe('Zu Seiten aufbereitenDokumente gemessen: 1 · Textmenge: rund 4 Tsd. Tokensmindestens 12 €')
    expect(zeile('uebersetzung')).toBe('ÜbersetzenTextmenge: weniger als 1.000 Tokensnoch ohne Preis')
    expect(zeile('nicht_zugeordnet')).toBe('Sonstiges–kostet nichts')
    // Zusammen: gelesene Dokumente, Seiten, Aufnahmezeit — Textmengen verschiedener Schritte werden nicht addiert.
    expect(text(container.querySelector('[data-verbrauch-summe]') as HTMLElement)).toBe('ZusammenDokumente: 2 · Seiten: 80 · Aufnahmen: 90 Minutenmindestens 12 €')
    expect(text(container)).toContain('„Mindestens“ heißt')
    expect(text(container)).toContain('nicht der Preis des ganzen Archivs')
    expect(text(container)).not.toMatch(/extraktion|transformation|einbettung/)
  })
  it('mit Hochrechnung (K5): Betrag mit ≈, Erklaerung und gemessener Anteil — nie als gemessene Zahl', () => {
    h.aufbauen = {
      ...GEMESSEN, hochrechnungVom: '2026-11-30',
      gesamt: { ...GEMESSEN.gesamt, kostenEur: 2, kostenStatus: 'bekannt', hochgerechnetEur: 38, hochgerechnetDokumente: 120, hochgerechnetMenge: { seiten: 1620, sekunden: 3600, zeichen: 2_340_000 }, gemessenAnteil: 0.05, gemessenAnteilMindestens: false },
      schritte: [
        { ...GEMESSEN.schritte[0], hochgerechnetEur: 30, hochgerechnetDokumente: 100, hochgerechnetMenge: { seiten: 1620, sekunden: 3600, zeichen: 0 }, gemessenAnteil: 0.0024, gemessenAnteilMindestens: false },
        { schritt: 'einbettung', jobs: 0, quellen: 0, tokens: 0, seiten: 0, sekunden: 0, kostenEur: null, kostenStatus: null, hochgerechnetEur: 8, hochgerechnetDokumente: 20, hochgerechnetMenge: { seiten: 0, sekunden: 0, zeichen: 2_340_000 }, gemessenAnteil: 0, gemessenAnteilMindestens: false, energieWh: null, hochgerechnetEnergieWh: null, energieUnvollstaendig: false },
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
    // 2.102.0: Die Menge der hochgerechneten Teile steht da — gemessen und geschaetzt zusammen, kein Strich.
    expect(zeile('extraktion')).toBe('Texte und Aufnahmen lesenDokumente: 102 · Seiten: 1.700 · Aufnahmen: 2,5 Stunden≈ 30 €')
    expect(zeile('einbettung')).toBe('Für die Suche vorbereitenDokumente: 20 · Textmenge: rund 2,3 Mio. Zeichen≈ 8,00 €')
    expect(text(aufbauen.querySelector('[data-verbrauch-summe]') as HTMLElement)).toBe('ZusammenDokumente: 102 · Seiten: 1.700 · Aufnahmen: 2,5 Stunden≈ 40 €')
    expect(text(aufbauen)).not.toMatch(/modell|Stichprobe|je Zeichen/i)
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
      schritte: [{ schritt: 'uebersetzung', jobs: 1, quellen: 1, tokens: 900, seiten: 0, sekunden: 0, kostenEur: null, kostenStatus: 'unbekannt', hochgerechnetEur: 8, hochgerechnetDokumente: 20, hochgerechnetMenge: KEINE_MENGE, gemessenAnteil: null, gemessenAnteilMindestens: false, energieWh: null, hochgerechnetEnergieWh: null, energieUnvollstaendig: false }],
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
    // Kein Schritt „Lesen" da: Die Zeile „Zusammen" nennt keine Menge — leer, ohne Strich.
    expect(text(aufbauen.querySelector('[data-verbrauch-summe]') as HTMLElement)).not.toContain('–')
    expect(text(aufbauen)).toContain('Für einen Teil der gemessenen Arbeit liegt noch kein Preis vor.')
  })
})
