/**
 * @fileoverview Hand-Korrekturen an Uebersetzungen: zuordnen, einsetzen, Zustand, Aktionen.
 *
 * Kern der Zusage „Human in the Loop": Was ein Mensch korrigiert hat, uebersteht
 * jedes Neu-Uebersetzen; aendert sich das Original, wird das sichtbar statt still
 * ueberschrieben.
 */

import { describe, expect, test } from 'vitest'
import { applyOverrides, hashText, resolveSectionOverrides } from '@/lib/doc-translations/overrides'
import { buildLocaleState } from '@/lib/doc-translations/state'
import { buildOverridePatch, buildSourceSnapshot, finalizeMachineTranslation } from '@/lib/doc-translations/machine-result'
import { computeMutation, TranslationInputError } from '@/lib/doc-translations/mutations'
import type { SectionOverride } from '@/lib/doc-translations/types'

const ORIGINAL_MD = '## Start\nThe talks hit a wall.\n\n## Programme\nTwo side events.\n'
const MACHINE_MD = '## Einstieg\nDie Gespräche landeten in einer Sackgasse.\n\n## Programm\nZwei Nebenveranstaltungen.\n'
const WHO = { by: 'moderation@example.org', at: '2026-11-28T10:00:00.000Z' }

/** Galerie-Eintrag vom Typ `website` (Textfelder: title, markdown, …) mit deutscher Uebersetzung. */
function doc(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    detailViewType: 'website',
    language: 'en',
    title: 'Shaping the transition',
    markdown: ORIGINAL_MD,
    translationStatus: { de: 'done' },
    translations: {
      gallery: { de: { title: 'Den Wandel gestalten' } },
      detail: { de: { title: 'Den Wandel gestalten', markdown: MACHINE_MD } },
    },
    ...extra,
  }
}

function save(d: Record<string, unknown>, index: number, value: string): Record<string, unknown> {
  const m = computeMutation({ docMetaJson: d, viewType: 'website', locale: 'de', action: 'save', target: { kind: 'section', index }, value, ...WHO })
  return { ...d, translationOverrides: { de: m.overrides } }
}

describe('resolveSectionOverrides', () => {
  const ov = (index: number, sourceHash: string): SectionOverride => ({ index, sourceHash, value: 'x', ...WHO })

  test('gleicher Fingerabdruck wandert mit dem Abschnitt', () => {
    const r = resolveSectionOverrides([ov(0, 'b')], ['a', 'b'])
    expect(r.byIndex.get(1)?.outdated).toBe(false)
  })

  test('geaendertes Original: Korrektur bleibt an ihrer Position und ist ueberholt', () => {
    const r = resolveSectionOverrides([ov(1, 'alt')], ['a', 'neu'])
    expect(r.byIndex.get(1)?.outdated).toBe(true)
    expect(r.orphans).toHaveLength(0)
  })

  test('Position gibt es nicht mehr: verwaist, nicht verworfen', () => {
    const r = resolveSectionOverrides([ov(5, 'alt')], ['a'])
    expect(r.byIndex.size).toBe(0)
    expect(r.orphans).toHaveLength(1)
  })
})

describe('applyOverrides', () => {
  test('ersetzt nur den korrigierten Abschnitt und behaelt den Leerraum', () => {
    const overrides = { fields: {}, sections: [{ index: 0, sourceHash: hashText('## Start\nThe talks hit a wall.'), value: '## Einstieg\nDie Gespräche gerieten ins Stocken.', ...WHO }] }
    const out = applyOverrides({ originalMarkdown: ORIGINAL_MD, machine: { markdown: MACHINE_MD }, overrides })
    expect(out.markdown).toBe('## Einstieg\nDie Gespräche gerieten ins Stocken.\n\n## Programm\nZwei Nebenveranstaltungen.\n')
  })

  test('wirft, wenn die Uebersetzung anders gegliedert ist als das Original', () => {
    const overrides = { fields: {}, sections: [{ index: 0, sourceHash: hashText('## Start\nThe talks hit a wall.'), value: 'x', ...WHO }] }
    expect(() => applyOverrides({ originalMarkdown: ORIGINAL_MD, machine: { markdown: 'Alles in einem Absatz.' }, overrides })).toThrow(/2\s+Abschnitte/)
  })
})

describe('Zustand und Aktionen', () => {
  test('ohne Korrektur: Titel und zwei Abschnitte, alle maschinell', () => {
    const s = buildLocaleState(doc(), 'website', 'de')
    expect(s.rows.map((r) => r.id)).toEqual(['field:title', 'section:0', 'section:1'])
    expect(s.counts).toEqual({ machine: 3, manual: 0, outdated: 0, missing: 0 })
    expect(s.rows[1].label).toBe('Abschnitt „Start“')
  })

  test('Korrektur speichern: Abschnitt ist von Hand, maschinelle Fassung bleibt einsehbar', () => {
    const d = save(doc(), 0, '## Einstieg\nDie Gespräche gerieten ins Stocken.')
    const row = buildLocaleState(d, 'website', 'de').rows[1]
    expect(row.status).toBe('manual')
    expect(row.translation).toContain('ins Stocken')
    expect(row.machine).toContain('Sackgasse')
    const patch = buildOverridePatch({ docMetaJson: d, viewType: 'website', locale: 'de', overrides: (d.translationOverrides as { de: never }).de })
    expect(patch.set['translations.detail.de.markdown']).toContain('ins Stocken')
    expect(patch.set['translationMachine.de']).toEqual({ title: 'Den Wandel gestalten', markdown: MACHINE_MD })
  })

  test('Neu-Uebersetzen ueberschreibt die Korrektur nicht', () => {
    const d = save(doc(), 0, '## Einstieg\nDie Gespräche gerieten ins Stocken.')
    const f = finalizeMachineTranslation({ docMetaJson: d, viewType: 'website', locale: 'de', gallery: { title: 'Neu' }, detail: { title: 'Neu', markdown: MACHINE_MD } })
    expect(f.detail.markdown).toContain('ins Stocken')
    expect(f.detail.markdown).toContain('Zwei Nebenveranstaltungen')
    expect(f.machine.markdown).toBe(MACHINE_MD)
    expect(f.source.sections).toHaveLength(2)
  })

  test('Original geaendert: maschineller Abschnitt und Korrektur gelten als ueberholt', () => {
    const snapshot = buildSourceSnapshot({ title: 'Shaping the transition', markdown: ORIGINAL_MD })
    const d = save(doc({ translationSource: { de: snapshot } }), 0, '## Einstieg\nKorrigiert.')
    const changed = { ...d, markdown: ORIGINAL_MD.replace('hit a wall', 'stalled').replace('Two', 'Three') }
    const s = buildLocaleState(changed, 'website', 'de')
    expect(s.rows[1].status).toBe('outdated')
    expect(s.rows[1].translation).toContain('Korrigiert')
    expect(s.rows[2].status).toBe('outdated')
    // „Fassung behalten" macht beide wieder aktuell.
    const keepManual = computeMutation({ docMetaJson: changed, viewType: 'website', locale: 'de', action: 'keep', target: { kind: 'section', index: 0 }, ...WHO })
    expect(buildLocaleState({ ...changed, translationOverrides: { de: keepManual.overrides } }, 'website', 'de').rows[1].status).toBe('manual')
    const keepMachine = computeMutation({ docMetaJson: changed, viewType: 'website', locale: 'de', action: 'keep', target: { kind: 'section', index: 1 }, ...WHO })
    expect(Object.keys(keepMachine.sourceSet)).toEqual(['sections.1'])
  })

  test('Korrektur verwerfen: die maschinelle Fassung gilt wieder', () => {
    const d = save(doc(), 0, '## Einstieg\nKorrigiert.')
    const m = computeMutation({ docMetaJson: d, viewType: 'website', locale: 'de', action: 'discard', target: { kind: 'section', index: 0 }, ...WHO })
    expect(m.overrides.sections).toHaveLength(0)
  })

  test('ungueltige Eingaben sind Eingabefehler', () => {
    const args = { docMetaJson: doc(), viewType: 'website', locale: 'de', ...WHO }
    expect(() => computeMutation({ ...args, action: 'save', target: { kind: 'section', index: 0 }, value: '  ' })).toThrow(TranslationInputError)
    expect(() => computeMutation({ ...args, action: 'save', target: { kind: 'section', index: 9 }, value: 'x' })).toThrow(TranslationInputError)
    expect(() => computeMutation({ ...args, action: 'discard', target: { kind: 'field', fieldKey: 'title' } })).toThrow(TranslationInputError)
    expect(() => computeMutation({ ...args, action: 'keep', target: { kind: 'field', fieldKey: 'title' } })).toThrow(TranslationInputError)
  })

  test('fehlende Uebersetzung: Status fehlt, Speichern verlangt erst eine Uebersetzung', () => {
    const d = doc({ translations: {}, translationStatus: {} })
    const s = buildLocaleState(d, 'website', 'de')
    expect(s.jobStatus).toBe('missing')
    expect(s.counts.missing).toBe(3)
    expect(() => computeMutation({ docMetaJson: d, viewType: 'website', locale: 'de', action: 'save', target: { kind: 'field', fieldKey: 'title' }, value: 'x', ...WHO })).toThrow(/erst übersetzen/)
  })

  test('unbekannter Job-Status wirft statt zu raten', () => {
    expect(() => buildLocaleState(doc({ translationStatus: { de: 'halb' } }), 'website', 'de')).toThrow(/Unbekannter/)
  })
})
