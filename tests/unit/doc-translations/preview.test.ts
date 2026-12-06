/**
 * @fileoverview Story-Vorschau in einer Zielsprache: wirksame Uebersetzung einsetzen,
 * Fehlendes im Original zeigen und namentlich melden.
 */

import { describe, it, expect } from 'vitest'
import { buildTranslatedPreview } from '@/lib/doc-translations/preview'
import type { LocaleState } from '@/lib/doc-translations/types'

function locale(rows: LocaleState['rows']): LocaleState {
  return { locale: 'de', jobStatus: 'done', counts: { machine: 0, manual: 0, outdated: 0, missing: 0 }, orphans: [], rows }
}

describe('buildTranslatedPreview', () => {
  it('setzt Felder und Abschnitte ein, Fehlendes bleibt im Original und wird genannt', () => {
    const out = buildTranslatedPreview({ title: 'Original', year: 2026 }, 'Body', locale([
      { id: 'field:title', kind: 'field', fieldKey: 'title', label: 'Titel', original: 'Original', translation: 'Übersetzt', machine: null, status: 'machine' },
      { id: 'field:summary', kind: 'field', fieldKey: 'summary', label: 'Kurzfassung', original: 'S', translation: null, machine: null, status: 'missing' },
      { id: 'section:0', kind: 'section', fieldKey: 'markdown', sectionIndex: 0, label: 'Abschnitt „Start“', original: '## Start', translation: '## Einstieg', machine: null, status: 'manual' },
      { id: 'section:1', kind: 'section', fieldKey: 'markdown', sectionIndex: 1, label: 'Abschnitt 2', original: 'Rest', translation: null, machine: null, status: 'missing' },
    ]))
    expect(out.meta).toEqual({ title: 'Übersetzt', year: 2026 })
    expect(out.markdown).toBe('## Einstieg\n\nRest')
    expect(out.untranslated).toEqual(['Kurzfassung', 'Abschnitt 2'])
  })

  it('Seitentext als ein Feld und ueberholte Zeilen fuer den Sprung', () => {
    const out = buildTranslatedPreview({}, 'Body', locale([
      { id: 'field:markdown', kind: 'field', fieldKey: 'markdown', label: 'Seitentext', original: 'Body', translation: 'Text', machine: null, status: 'outdated' },
    ]))
    expect(out.markdown).toBe('Text')
    expect(out.attention.map((r) => r.id)).toEqual(['field:markdown'])
  })

  it('ohne Seitentext-Zeilen bleibt der Body unveraendert', () => {
    expect(buildTranslatedPreview({}, 'Body', locale([])).markdown).toBe('Body')
  })
})
