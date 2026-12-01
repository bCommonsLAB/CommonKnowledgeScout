/**
 * Spalte „Menge" im Reiter „Aufbauen im Einzelnen" (2.102.0): Auch
 * hochgerechnete Zeilen nennen eine Menge — in Alltagseinheiten, ohne Preis,
 * Stichprobe oder Modell. Addiert wird nur, was dieselbe Einheit hat.
 */
import { describe, expect, it } from 'vitest'
import type { AufbauenSchritt } from '@/lib/verbrauch/oeffentlich-aufbauen'
import { gesamtMenge, schrittMenge } from '@/lib/verbrauch/oeffentlich-menge'
import de from '../../../packages/i18n/src/translations/de.json'

const TEXTE = (de as unknown as { verbrauch: { menge: Record<string, string> } }).verbrauch.menge
/** Wie `mengeText` der Seite, mit den deutschen Texten. */
const satz = (teile: ReturnType<typeof schrittMenge>): string =>
  teile.map((t) => TEXTE[t.art].replace('{anzahl}', new Intl.NumberFormat('de-DE').format(t.anzahl))).join(' · ')

const zeile = (schritt: AufbauenSchritt['schritt'], ueber: Partial<AufbauenSchritt> = {}): AufbauenSchritt => ({
  schritt, jobs: 0, quellen: 0, tokens: 0, seiten: 0, sekunden: 0, kostenEur: null, kostenStatus: null, hochgerechnetEur: 1, hochgerechnetDokumente: 0, energieWh: null, hochgerechnetEnergieWh: null, energieUnvollstaendig: false,
  hochgerechnetMenge: { seiten: 0, sekunden: 0, zeichen: 0 }, gemessenAnteil: 0, gemessenAnteilMindestens: false, ...ueber,
})
const menge = (s: AufbauenSchritt) => satz(schrittMenge(s.schritt, s))

describe('schrittMenge', () => {
  it('nennt fuer vollstaendig hochgerechnete Schritte Stueck und Menge — vorher stand dort ein Strich', () => {
    expect(menge(zeile('extraktion', { hochgerechnetDokumente: 953, hochgerechnetMenge: { seiten: 16429, sekunden: 0, zeichen: 0 } }))).toBe('Dokumente: 953 · Seiten: 16.429')
    expect(menge(zeile('einbettung', { hochgerechnetDokumente: 968 }))).toBe('Dokumente: 968')
    expect(menge(zeile('transformation', { hochgerechnetDokumente: 968, hochgerechnetMenge: { seiten: 0, sekunden: 0, zeichen: 38_420_000 } }))).toBe('Aufbereitungen geschätzt: 968 · Textmenge: rund 38,4 Mio. Zeichen')
    expect(menge(zeile('bildanalyse', { hochgerechnetDokumente: 12 }))).toBe('Bildbeschreibungen geschätzt: 12')
  })

  it('zaehlt gemessen Quelldateien, nicht Laeufe: 40 Laeufe ohne Quelle und 100 geschaetzte Dokumente sind 100 Dokumente, nicht 140', () => {
    expect(menge(zeile('extraktion', { jobs: 40, quellen: 0, hochgerechnetDokumente: 100 }))).toBe('Dokumente: 100')
    // Zwei Laeufe derselben Datei: ein Dokument.
    expect(menge(zeile('extraktion', { jobs: 2, quellen: 1, seiten: 20 }))).toBe('Dokumente: 1 · Seiten: 20')
    expect(menge(zeile('einbettung', { jobs: 5, quellen: 3, hochgerechnetDokumente: 97 }))).toBe('Dokumente: 100')
  })

  it('nennt keine Stueckzahl, wenn ein Schritt nur Laeufe ohne Quelle hat — keine Laeufe als Dokumente verkleidet', () => {
    expect(menge(zeile('extraktion', { jobs: 40, quellen: 0, seiten: 800 }))).toBe('Seiten: 800')
    expect(schrittMenge('einbettung', zeile('einbettung', { jobs: 40, quellen: 0 }))).toEqual([])
    expect(schrittMenge('transformation', zeile('transformation', { jobs: 40, quellen: 0 }))).toEqual([])
  })

  it('haelt bei der Transformation gemessene Dokumente und geschaetzte Aufbereitungen getrennt — verschiedene Einheiten, nie eine Summe', () => {
    const t = zeile('transformation', { jobs: 4, quellen: 3, tokens: 92_160, hochgerechnetDokumente: 968, hochgerechnetMenge: { seiten: 0, sekunden: 0, zeichen: 50_000 } })
    expect(menge(t)).toBe('Dokumente gemessen: 3 · Aufbereitungen geschätzt: 968 · Textmenge: rund 92 Tsd. Tokens · Textmenge: rund 50 Tsd. Zeichen')
    expect(schrittMenge('transformation', t).some((teil) => teil.anzahl === 971 || teil.anzahl === 972)).toBe(false)
    expect(menge(zeile('transformation', { jobs: 1, quellen: 1 }))).toBe('Dokumente gemessen: 1')
    expect(menge(zeile('bildanalyse', { jobs: 2, quellen: 2, hochgerechnetDokumente: 12 }))).toBe('Dokumente gemessen: 2 · Bildbeschreibungen geschätzt: 12')
  })

  it('rundet die Textmenge in Zeichen wie die in Tokens — keine rohen Zeichenzahlen', () => {
    const mit = (zeichen: number) => menge(zeile('einbettung', { hochgerechnetDokumente: 1, hochgerechnetMenge: { seiten: 0, sekunden: 0, zeichen } }))
    expect(mit(400)).toBe('Dokumente: 1 · Textmenge: weniger als 1.000 Zeichen')
    expect(mit(91_321)).toBe('Dokumente: 1 · Textmenge: rund 91 Tsd. Zeichen')
    expect(mit(2_340_000)).toBe('Dokumente: 1 · Textmenge: rund 2,3 Mio. Zeichen')
  })

  it('zaehlt Seiten und Aufnahmezeit zusammen: dieselbe Einheit, gemessen wie geschaetzt', () => {
    expect(menge(zeile('extraktion', { jobs: 2, quellen: 2, seiten: 80, sekunden: 5400, hochgerechnetDokumente: 100, hochgerechnetMenge: { seiten: 1620, sekunden: 3600, zeichen: 0 } })))
      .toBe('Dokumente: 102 · Seiten: 1.700 · Aufnahmen: 2,5 Stunden')
  })

  it('nennt bei Schritten, die nie hochgerechnet werden, keine Stueckzahl; ohne jede Menge bleibt die Liste leer', () => {
    expect(menge(zeile('uebersetzung', { jobs: 3, quellen: 3, tokens: 900 }))).toBe('Textmenge: weniger als 1.000 Tokens')
    expect(schrittMenge('nicht_zugeordnet', zeile('nicht_zugeordnet', { jobs: 1, quellen: 1 }))).toEqual([])
    expect(schrittMenge('extraktion', zeile('extraktion'))).toEqual([])
  })
})

describe('gesamtMenge', () => {
  const gesamt = (ueber: Partial<AufbauenSchritt> = {}) => ({ ...zeile('extraktion', ueber), aufrufe: 0, ohneAngabe: 0 })

  it('nennt die gelesenen Dokumente, ihre Seiten und ihre Aufnahmezeit — keine Textmenge ueber Schritte hinweg', () => {
    const teile = gesamtMenge({
      gesamt: gesamt({ jobs: 43, quellen: 2, seiten: 80, tokens: 4000, hochgerechnetDokumente: 1921, hochgerechnetMenge: { seiten: 16429, sekunden: 0, zeichen: 38_000_000 } }),
      // 42 Laeufe im Lesen, davon 40 ohne Quelle: gelesen sind 2 gemessene und 953 geschaetzte Dokumente.
      schritte: [zeile('extraktion', { jobs: 42, quellen: 2, seiten: 80, hochgerechnetDokumente: 953 }), zeile('transformation', { jobs: 1, quellen: 1, hochgerechnetDokumente: 968 })],
    })
    expect(satz(teile)).toBe('Dokumente: 955 · Seiten: 16.509')
  })

  it('bleibt leer, wenn es nichts gibt, das ueber die Schritte dasselbe meint — die Seite zeigt dann keinen Strich', () => {
    expect(gesamtMenge({ gesamt: gesamt({ tokens: 4000, hochgerechnetDokumente: 968 }), schritte: [zeile('transformation', { hochgerechnetDokumente: 968 })] })).toEqual([])
    expect(gesamtMenge({ gesamt: gesamt({ jobs: 40 }), schritte: [zeile('extraktion', { jobs: 40, quellen: 0 })] })).toEqual([])
  })
})
