/**
 * ADR 0013: Library-Texte je Oberflaechensprache — Auswahl der Fassung,
 * Pruefung der Schreibwege und die Sicht der Besucher-Routen.
 */
import { describe, expect, it, vi } from 'vitest'
import { antwortArtenAus, pickLocalized, pruefeLocalized, LOCALIZED_FIELDS } from '@ks/contracts'
import {
  facetValueLabels,
  localizeChatTexts,
  localizeFacetDefs,
  localizePublicTexts,
} from '@/lib/public-texts/localize-library-texts'

describe('pickLocalized', () => {
  const gallery = {
    headline: 'Discover the sessions',
    filterDescription: 'Filter by theme',
    localized: { fr: { headline: 'Découvrez les sessions', filterDescription: '  ' } },
  }

  it('waehlt die Fassung der Sprache und behaelt die Grundfassung fuer leere oder fehlende Felder', () => {
    expect(pickLocalized(gallery, 'fr')).toEqual({ headline: 'Découvrez les sessions', filterDescription: 'Filter by theme' })
  })

  it('ohne Fassung der Sprache gilt die Grundfassung, ohne `localized`', () => {
    expect(pickLocalized(gallery, 'en')).toEqual({ headline: 'Discover the sessions', filterDescription: 'Filter by theme' })
  })

  it('eine Gruppe ohne Fassungen bleibt unveraendert (Library ohne Fassungen)', () => {
    const roh = { headline: 'FOSDEM talks', menuLabel: 'Talks' }
    expect(pickLocalized(roh, 'fr')).toEqual(roh)
  })

  it('ist idempotent und vertraegt undefined', () => {
    const einmal = pickLocalized(gallery, 'fr')
    expect(pickLocalized(einmal, 'fr')).toEqual(einmal)
    expect(pickLocalized(undefined, 'fr')).toBeUndefined()
  })

  it('meldet eine kaputte Fassung laut und zeigt die Grundfassung', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(pickLocalized({ headline: 'A', localized: { fr: 'kaputt' } }, 'fr')).toEqual({ headline: 'A' })
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })
})

describe('pruefeLocalized', () => {
  it('nimmt bekannte Sprachen und Felder an', () => {
    expect(pruefeLocalized({ fr: { headline: 'x' }, de: {} }, LOCALIZED_FIELDS.gallery, 'gallery.localized')).toEqual([])
  })

  it('weist unbekannte Sprache, unbekanntes Feld und Nicht-Text ab', () => {
    const gruende = pruefeLocalized({ pt: {}, fr: { href: '/x', headline: 3 } }, LOCALIZED_FIELDS.mitreden, 'mitreden.localized')
    expect(gruende).toHaveLength(3)
    expect(gruende.join(' ')).toMatch(/pt: unbekannte Sprache/)
    expect(gruende.join(' ')).toMatch(/fr\.href: kein übersetzbares Feld/)
    expect(gruende.join(' ')).toMatch(/fr\.headline: muss Text sein/)
  })
})

describe('Sicht der Besucher-Routen', () => {
  it('localizePublicTexts uebersetzt Name, Beschreibung, Galerie, Story und Mitreden', () => {
    const sicht = localizePublicTexts({
      slugName: 'cop', publicName: 'COP Climate Conferences', description: 'Sessions', isPublic: true,
      localized: { fr: { publicName: 'Conférences climat COP' } },
      gallery: { menuLabel: 'Sessions', localized: { fr: { menuLabel: 'Séances' } } },
      story: { topicsTitle: 'Topics', localized: { fr: { topicsTitle: 'Thèmes' } } },
      mitreden: { headline: 'Join', href: '/x', localized: { fr: { headline: 'Participer' } } },
    }, 'fr')
    expect(sicht).toEqual({
      publicName: 'Conférences climat COP',
      description: 'Sessions',
      gallery: { menuLabel: 'Séances' },
      story: { topicsTitle: 'Thèmes' },
      mitreden: { headline: 'Participer', href: '/x' },
    })
  })

  it('localizeChatTexts waehlt Platzhalter und Fusszeile', () => {
    expect(localizeChatTexts({ placeholder: 'Ask', footerText: 'Footer', localized: { it: { placeholder: 'Chiedi' } } }, 'it'))
      .toEqual({ placeholder: 'Chiedi', maxCharsWarningMessage: undefined, footerText: 'Footer' })
  })

  it('Facetten: Bezeichnung und Woerterbuch uebersetzt, `wert` und `metaKey` unveraendert', () => {
    const facets = [{
      metaKey: 'themes', label: 'Theme', localized: { fr: { label: 'Thème' } },
      werte: [
        { wert: 'climate-finance', label: 'Climate finance', bedeutung: 'Finance', localized: { fr: { label: 'Finance climatique', wert: 'boese' } } },
        { wert: 'gender', label: 'Gender' },
      ],
    }]
    const sicht = localizeFacetDefs(facets as never, 'fr')
    expect(sicht?.[0]).toEqual({
      metaKey: 'themes', label: 'Thème',
      werte: [
        { wert: 'climate-finance', label: 'Finance climatique', bedeutung: 'Finance' },
        { wert: 'gender', label: 'Gender' },
      ],
    })
    expect([...facetValueLabels(facets[0] as never, 'fr')]).toEqual([['climate-finance', 'Finance climatique'], ['gender', 'Gender']])
  })
})

describe('antwortArtenAus mit Sprache', () => {
  const varianten = {
    kurz: { text: 'R', label: 'Short', description: 'One paragraph', localized: { de: { label: 'Kurz' } } },
    nurFr: { text: 'R', localized: { fr: { label: 'Seulement' } } },
  }

  it('zeigt die Fassung, die Grundfassung entscheidet ueber die Wahl', () => {
    expect(antwortArtenAus(varianten, 'de')).toEqual([{ name: 'kurz', label: 'Kurz', description: 'One paragraph' }])
    expect(antwortArtenAus(varianten, 'fr')).toEqual([{ name: 'kurz', label: 'Short', description: 'One paragraph' }])
    expect(antwortArtenAus(varianten)).toEqual([{ name: 'kurz', label: 'Short', description: 'One paragraph' }])
  })
})
