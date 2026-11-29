/**
 * @fileoverview Seitentext in Abschnitte zerlegen — verlustfrei und nach derselben Regel
 * fuer Original und Uebersetzung.
 */

import { describe, expect, test } from 'vitest'
import { detectSectionMode, sectionLabel, splitMarkdownSections, splitOriginal, trailingWhitespace } from '@/lib/doc-translations/sections'

const WEBSITE = [
  '<!-- section layout=hero bg=dark -->',
  '## Einstieg',
  'Text eins.',
  '<!-- /section -->',
  '',
  '<!-- section layout=text bg=light -->',
  'Ohne Ueberschrift.',
  '<!-- /section -->',
  '',
].join('\n')

describe('splitMarkdownSections', () => {
  test('Sektions-Bloecke trennen, Ueberschriften darin nicht', () => {
    const { mode, parts } = splitOriginal(WEBSITE)
    expect(mode).toBe('marker')
    expect(parts).toHaveLength(2)
    expect(parts.join('')).toBe(WEBSITE)
    expect(parts[1].startsWith('<!-- section layout=text')).toBe(true)
  })

  test('ohne Marker trennen Ueberschriften der Ebene 1 und 2, nicht Ebene 3', () => {
    const md = 'Vorspann\n\n# Eins\nA\n### Unterpunkt\nB\n## Zwei\nC\n'
    const { mode, parts } = splitOriginal(md)
    expect(mode).toBe('heading')
    expect(parts).toEqual(['Vorspann\n\n', '# Eins\nA\n### Unterpunkt\nB\n', '## Zwei\nC\n'])
    expect(parts.join('')).toBe(md)
  })

  test('Leerraum vor dem ersten Trenner haengt am ersten Abschnitt', () => {
    expect(splitMarkdownSections('\n\n# Eins\nA\n', 'heading')).toEqual(['\n\n# Eins\nA\n'])
  })

  test('Rauten in Code-Bloecken sind keine Ueberschriften', () => {
    const md = '# Eins\n```\n# kein Titel\n```\n## Zwei\n'
    expect(splitMarkdownSections(md, 'heading')).toHaveLength(2)
  })

  test('Text ohne Trenner ist ein Abschnitt, leerer Text keiner', () => {
    expect(splitMarkdownSections('nur Text', 'heading')).toEqual(['nur Text'])
    expect(splitMarkdownSections('', 'heading')).toEqual([])
  })

  test('die Regel des Originals gilt auch fuer die Uebersetzung', () => {
    // Uebersetzung mit zusaetzlicher Ueberschrift, aber gleichen Markern: weiter 2 Abschnitte.
    const translated = WEBSITE.replace('Ohne Ueberschrift.', '## Neu\nSenza titolo.')
    expect(detectSectionMode(translated)).toBe('marker')
    expect(splitMarkdownSections(translated, 'marker')).toHaveLength(2)
  })
})

describe('Hilfen', () => {
  test('sectionLabel nimmt die erste Ueberschrift, sonst die Nummer', () => {
    const { parts } = splitOriginal(WEBSITE)
    expect(sectionLabel(parts[0], 0)).toBe('Abschnitt „Einstieg“')
    expect(sectionLabel(parts[1], 1)).toBe('Abschnitt 2')
  })

  test('trailingWhitespace liefert den Leerraum am Ende', () => {
    expect(trailingWhitespace('abc\n\n')).toBe('\n\n')
    expect(trailingWhitespace('abc')).toBe('')
  })
})
