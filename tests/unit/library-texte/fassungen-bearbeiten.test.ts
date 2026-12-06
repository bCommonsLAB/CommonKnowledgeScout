/**
 * ADR 0014: Bereich „Sprachfassungen" — Sicht je Sprache und Schreibweg, der
 * nur Fassungen aendert, unbekannte Orte abweist und '' als Loeschen nimmt.
 */
import { describe, expect, it } from 'vitest'
import { fassungenSicht, wendeFassungenAn } from '@/lib/library-texte/fassungen-bearbeiten'

function library() {
  return {
    id: 'lib-1', label: 'COP', type: 'local', path: '/x', isEnabled: true, transcription: 'shadowTwin',
    config: {
      publicPublishing: {
        slugName: 'cop', publicName: 'COP', description: 'Sessions der COP', isPublic: true,
        gallery: { headline: 'Discover', localized: { fr: { headline: 'Découvrez' } } },
      },
      chat: {
        placeholder: 'Ask',
        gallery: { facets: [{ metaKey: 'themes', label: 'Theme', type: 'string[]', werte: [{ wert: 'gender', label: 'Gender' }] }] },
      },
    },
  } as never
}

describe('fassungenSicht', () => {
  it('zeigt Ort, Grundtext und Fassung der Sprache', () => {
    expect(fassungenSicht(library(), 'fr')).toEqual([
      { ort: 'publicName', text: 'COP', fassung: '' },
      { ort: 'description', text: 'Sessions der COP', fassung: '' },
      { ort: 'gallery.headline', text: 'Discover', fassung: 'Découvrez' },
      { ort: 'chat.placeholder', text: 'Ask', fassung: '' },
      { ort: 'facetten.themes.label', text: 'Theme', fassung: '' },
      { ort: 'facetten.themes.werte.gender.label', text: 'Gender', fassung: '' },
    ])
  })
})

describe('wendeFassungenAn', () => {
  it('setzt und loescht Fassungen, Grundtexte bleiben, das Original unberuehrt', () => {
    const lib = library() as unknown as { config: Record<string, unknown> }
    const r = wendeFassungenAn(lib as never, 'fr', {
      'gallery.headline': '', 'facetten.themes.werte.gender.label': ' Genre ', 'chat.placeholder': '',
    })
    expect(r.geaendert).toEqual(['gallery.headline', 'facetten.themes.werte.gender.label'])
    expect(r.publicPublishing?.gallery).toEqual({ headline: 'Discover' })
    expect(r.chat?.gallery?.facets?.[0].werte?.[0]).toEqual({ wert: 'gender', label: 'Gender', localized: { fr: { label: 'Genre' } } })
    expect((lib.config.publicPublishing as { gallery: { localized?: unknown } }).gallery.localized).toBeDefined()
  })

  it('weist unbekannte Orte ab (auch Felder ohne Grundtext)', () => {
    expect(() => wendeFassungenAn(library(), 'fr', { 'gallery.subtitle': 'x' })).toThrow(/Unbekannter Ort.*gallery\.subtitle/)
    expect(() => wendeFassungenAn(library(), 'fr', { 'facetten.themes.metaKey': 'x' })).toThrow(/Unbekannter Ort/)
  })
})
