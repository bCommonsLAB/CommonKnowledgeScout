/**
 * Website-Seiten abschnittsweise uebersetzen (Befund 02.12.2026, Marker-Guard
 * „Sektions-Anzahl veraendert: 4 -> 3"): Das Modell sieht die Marker nicht,
 * jede Sektion ist ein eigenes Pflichtfeld.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const translateGenericData = vi.fn()
const translateTextMap = vi.fn()
vi.mock('@/lib/chat/common/document-translation', () => ({ translateGenericData: (...a: unknown[]) => translateGenericData(...a) }))
vi.mock('@/lib/chat/common/translate-text-map', () => ({ translateTextMap: (...a: unknown[]) => translateTextMap(...a) }))

import {
  setzeWebsiteMarkdownZusammen, texteDerSeite, translateWebsiteData, zerlegeWebsiteMarkdown,
} from '@/lib/website/website-translation'
import { checkWebsiteMarkdownTranslation } from '@/lib/website/website-translation-guard'

const SEITE = [
  '<!-- section layout=full-image bg=dark -->',
  '# What was said at COP31?',
  '',
  '![Plenary](https://blob.example/a.jpg)',
  '<!-- /section -->',
  '',
  '<!-- section layout=text-only bg=light -->',
  'Beyond the deadlock.',
  '<!-- /section -->',
  '<!-- section layout=story bg=light rules=kurz placeholder="Ask the sources" -->',
  '<!-- /section -->',
  '<!-- section layout=text-only bg=linen -->',
  'Sources and method.',
  '<!-- /section -->',
  '',
].join('\n')

describe('zerlegeWebsiteMarkdown / setzeWebsiteMarkdownZusammen', () => {
  it('nimmt nur Text mit Inhalt als Abschnitt; Marker und leere Sektionen bleiben', () => {
    const seite = zerlegeWebsiteMarkdown(SEITE)
    expect([...seite.abschnitte.values()]).toEqual(['abschnitt_1', 'abschnitt_2', 'abschnitt_3'])
    const texte = texteDerSeite(seite)
    expect(texte.abschnitt_2).toBe('Beyond the deadlock.')
    expect(texte.marker_1).toBe('Ask the sources')
    expect(Object.keys(texte)).toHaveLength(4)
  })

  it('ohne Uebersetzung ergibt das Zusammensetzen exakt das Original', () => {
    const seite = zerlegeWebsiteMarkdown(SEITE)
    expect(setzeWebsiteMarkdownZusammen(seite, texteDerSeite(seite))).toBe(SEITE)
  })

  it('wirft, wenn ein Abschnitt fehlt', () => {
    const seite = zerlegeWebsiteMarkdown(SEITE)
    expect(() => setzeWebsiteMarkdownZusammen(seite, { abschnitt_1: 'x' })).toThrow(/abschnitt_2 fehlt/)
  })
})

describe('translateWebsiteData', () => {
  beforeEach(() => {
    translateGenericData.mockReset()
    translateTextMap.mockReset()
  })

  it('uebersetzt die Felder ohne Body, dann den Body je Abschnitt; der Marker-Guard ist zufrieden', async () => {
    translateGenericData.mockImplementation(async (d: Record<string, unknown>) => ({ ...d, title: 'Accueil' }))
    translateTextMap.mockResolvedValue({
      abschnitt_1: '# Qu\'a-t-on dit à la COP31 ?\n\n![Plenary](https://blob.example/a.jpg)',
      abschnitt_2: 'Au-delà du blocage.',
      abschnitt_3: 'Sources et méthode.',
      marker_1: 'Interrogez les "sources"',
    })
    const out = await translateWebsiteData({ title: 'Home', markdown: SEITE }, 'fr', 'en')
    expect(translateGenericData.mock.calls[0][0]).toEqual({ title: 'Home', markdown: '' })
    expect(Object.keys(translateTextMap.mock.calls[0][0].texte)).toEqual(['abschnitt_1', 'abschnitt_2', 'abschnitt_3', 'marker_1'])
    expect(JSON.stringify(translateTextMap.mock.calls[0][0].texte)).not.toContain('<!--')
    expect(out.markdown).toContain('rules=kurz placeholder="Interrogez les ”sources”" -->')
    expect(out.title).toBe('Accueil')
    expect(out.markdown).toContain('Au-delà du blocage.')
    expect(checkWebsiteMarkdownTranslation(SEITE, out.markdown as string)).toEqual([])
  })

  it('ohne Body wie bisher generisch', async () => {
    translateGenericData.mockResolvedValue({ title: 'Accueil' })
    await translateWebsiteData({ title: 'Home' }, 'fr', 'en')
    expect(translateGenericData).toHaveBeenCalledWith({ title: 'Home' }, 'website', 'fr', 'en', undefined, undefined)
    expect(translateTextMap).not.toHaveBeenCalled()
  })
})
