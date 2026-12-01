/**
 * Bezeichnungen der benannten Regelsaetze ueber die Bruecke (Owner 01.12.2026,
 * „Art der Antwort"): Text und Bezeichnung sind getrennte Teil-Updates, die
 * Lesesicht haelt `varianten` als { name: text } und stellt die Bezeichnungen
 * daneben; gespeichert wird reiner Text oder { text, label, description? }.
 */
import { describe, it, expect } from 'vitest'
import { chatSicht, wendeKonfigurationAn } from '@/lib/mcp/konfiguration-bereiche'
import { variantenSicht, wendeVariantenAn } from '@/lib/mcp/konfiguration-varianten'
import { validiereChatKonfiguration } from '@/lib/services/chat-config-validation'

const ALT = { einladung: 'Ein Absatz je Sitzung.', kurz: { text: 'Knapp.', label: 'Kurzfassung', description: 'Drei Saetze.' } }

describe('variantenSicht', () => {
  it('trennt Texte und Bezeichnungen; reiner Text hat keine Bezeichnung', () => {
    expect(variantenSicht(ALT)).toEqual({
      varianten: { einladung: 'Ein Absatz je Sitzung.', kurz: 'Knapp.' },
      bezeichnungen: { kurz: { label: 'Kurzfassung', description: 'Drei Saetze.' } },
    })
    expect(variantenSicht(undefined)).toEqual({ varianten: {}, bezeichnungen: {} })
  })
})

describe('wendeVariantenAn', () => {
  it('setzt eine Bezeichnung an reinen Text und speichert dann das Objekt', () => {
    const { varianten, geaendert } = wendeVariantenAn(ALT, undefined, { einladung: { label: ' Einladung zu den Sitzungen ' } })
    expect(geaendert).toEqual(['bezeichnungen.einladung'])
    expect(varianten.einladung).toEqual({ text: 'Ein Absatz je Sitzung.', label: 'Einladung zu den Sitzungen' })
    expect(varianten.kurz).toEqual(ALT.kurz)
  })

  it('ein Text-Update laesst die Bezeichnung stehen; leerer Text loescht den Regelsatz samt Bezeichnung', () => {
    const neu = wendeVariantenAn(ALT, { kurz: 'Noch knapper.' }, undefined)
    expect(neu.geaendert).toEqual(['varianten.kurz'])
    expect(neu.varianten.kurz).toEqual({ text: 'Noch knapper.', label: 'Kurzfassung', description: 'Drei Saetze.' })
    const weg = wendeVariantenAn(ALT, { kurz: '' }, undefined)
    expect(weg.varianten).toEqual({ einladung: 'Ein Absatz je Sitzung.' })
  })

  it('label "" nimmt den Regelsatz aus der Auswahl: zurueck zum reinen Text', () => {
    const { varianten, geaendert } = wendeVariantenAn(ALT, undefined, { kurz: { label: '' } })
    expect(geaendert).toEqual(['bezeichnungen.kurz'])
    expect(varianten.kurz).toBe('Knapp.')
  })

  it('unveraendert meldet nichts', () => {
    expect(wendeVariantenAn(ALT, { kurz: 'Knapp.' }, { kurz: { label: 'Kurzfassung', description: 'Drei Saetze.' } }).geaendert).toEqual([])
  })

  it('Text und Bezeichnung in einem Aufruf: neuer Regelsatz mit Bezeichnung', () => {
    const { varianten } = wendeVariantenAn(undefined, { neu: 'Text.' }, { neu: { label: 'Neu' } })
    expect(varianten).toEqual({ neu: { text: 'Text.', label: 'Neu' } })
  })

  it('wirft bei unbekanntem Regelsatz und bei Erklaerung ohne Bezeichnung (kein stilles Uebergehen)', () => {
    expect(() => wendeVariantenAn(ALT, undefined, { fehlt: { label: 'X' } })).toThrow(/„fehlt" gibt es nicht — vorhanden: einladung, kurz/)
    expect(() => wendeVariantenAn(ALT, { kurz: '' }, { kurz: { label: 'X' } })).toThrow(/gibt es nicht/)
    expect(() => wendeVariantenAn(ALT, undefined, { kurz: { label: '', description: 'ohne' } })).toThrow(/Erklaerung ohne Bezeichnung/)
  })
})

describe('wendeKonfigurationAn mit bezeichnungen', () => {
  const CHAT = { gallery: { detailViewType: 'book', facets: [] }, antwortregelnVarianten: { einladung: 'Ein Absatz je Sitzung.' } }

  it('Lesesicht zeigt die Bezeichnung, und das Ergebnis besteht die Pruefung des Formulars', () => {
    const { chat, geaendert } = wendeKonfigurationAn(CHAT, { bezeichnungen: { einladung: { label: 'Einladung', description: 'Ein Absatz je Sitzung.' } } })
    expect(geaendert).toEqual(['bezeichnungen.einladung'])
    expect(chatSicht(chat, 'antwortregeln')).toEqual({
      text: null,
      varianten: { einladung: 'Ein Absatz je Sitzung.' },
      bezeichnungen: { einladung: { label: 'Einladung', description: 'Ein Absatz je Sitzung.' } },
    })
    expect(validiereChatKonfiguration(chat).ok).toBe(true)
  })
})
