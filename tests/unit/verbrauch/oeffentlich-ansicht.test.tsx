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
  kostenVerfuegbar: true, abgeschnitten: false, von: '2026-11-30', bis: '2026-12-02',
  gesamt: { jobs: 2, aufrufe: 5, ohneAngabe: 0, tokens: 4000, seiten: 80, sekunden: 5400, kostenEur: 12.6, kostenStatus: 'untergrenze' },
  schritte: [
    { schritt: 'extraktion', jobs: 2, tokens: 0, seiten: 80, sekunden: 5400, kostenEur: 0.072, kostenStatus: 'bekannt' },
    { schritt: 'transformation', jobs: 1, tokens: 4000, seiten: 0, sekunden: 0, kostenEur: 12.5, kostenStatus: 'untergrenze' },
    { schritt: 'uebersetzung', jobs: 1, tokens: 900, seiten: 0, sekunden: 0, kostenEur: null, kostenStatus: 'unbekannt' },
    { schritt: 'nicht_zugeordnet', jobs: 1, tokens: 0, seiten: 0, sekunden: 0, kostenEur: 0, kostenStatus: 'kostenlos' },
  ],
}
const LEER: AufbauenAntwort = {
  kostenVerfuegbar: true, abgeschnitten: false, von: null, bis: null, schritte: [],
  gesamt: { jobs: 0, aufrufe: 0, ohneAngabe: 0, tokens: 0, seiten: 0, sekunden: 0, kostenEur: null, kostenStatus: null },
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
})
