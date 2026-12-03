/**
 * Modell-Auswahlfeld (02.12.2026): ein gespeicherter Wert ausserhalb der Liste
 * wird gewarnt; ein Ladefehler der Liste ist KEIN unbekanntes Modell.
 */
import { describe, expect, it } from 'vitest'
import { UNBEKANNT_WARNUNG, bewerteModellAuswahl, unbekannterEintragText } from '@/components/shared/llm-model-auswahl-stand'

const LISTE = ['anbieter/a', 'anbieter/b']

describe('bewerteModellAuswahl', () => {
  it('warnt bei einem gespeicherten Wert, der nicht in der Liste steht', () => {
    expect(bewerteModellAuswahl({ value: 'anbieter/alt', modelIds: LISTE, isLoading: false, ladeFehler: null }))
      .toEqual({ art: 'unbekannt', modelId: 'anbieter/alt' })
    expect(unbekannterEintragText('anbieter/alt')).toBe('anbieter/alt — nicht mehr in der Modellliste')
    expect(UNBEKANNT_WARNUNG).toContain('(kein Default)')
  })

  it('warnt auch bei leerer Liste, solange ein Wert gespeichert ist', () => {
    expect(bewerteModellAuswahl({ value: 'anbieter/alt', modelIds: [], isLoading: false, ladeFehler: null }).art).toBe('unbekannt')
  })

  it('zeigt bei einem Ladefehler den Fehler statt einer Falschwarnung', () => {
    expect(bewerteModellAuswahl({ value: 'anbieter/alt', modelIds: [], isLoading: false, ladeFehler: 'HTTP 500' }))
      .toEqual({ art: 'ladefehler', meldung: 'HTTP 500' })
  })

  it('schweigt bei bekanntem, leerem Wert und waehrend des Ladens', () => {
    expect(bewerteModellAuswahl({ value: 'anbieter/a', modelIds: LISTE, isLoading: false, ladeFehler: null }).art).toBe('keiner')
    expect(bewerteModellAuswahl({ value: '', modelIds: LISTE, isLoading: false, ladeFehler: null }).art).toBe('keiner')
    expect(bewerteModellAuswahl({ value: undefined, modelIds: LISTE, isLoading: false, ladeFehler: null }).art).toBe('keiner')
    expect(bewerteModellAuswahl({ value: 'anbieter/alt', modelIds: [], isLoading: true, ladeFehler: null }).art).toBe('keiner')
  })
})
