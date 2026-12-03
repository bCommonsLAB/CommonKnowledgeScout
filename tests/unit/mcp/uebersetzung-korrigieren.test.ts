/**
 * @fileoverview Helfer der Werkzeuge uebersetzungen_lesen / uebersetzung_korrigieren.
 *
 * Zeilen-Kennungen und Ersetzungen raten nichts: Unbekanntes und Mehrdeutiges ist
 * ein Eingabefehler mit Klartext.
 */

import { describe, it, expect } from 'vitest'
import { parseZeile, spracheKompakt, wendeErsetzungenAn } from '@/lib/mcp/uebersetzung-korrigieren'
import { TranslationInputError } from '@/lib/doc-translations/mutations'
import type { LocaleState } from '@/lib/doc-translations/types'

describe('parseZeile', () => {
  it('liest Feld, Abschnitt und verwaiste Korrektur', () => {
    expect(parseZeile('field:hero_title')).toEqual({ kind: 'field', fieldKey: 'hero_title' })
    expect(parseZeile('section:3')).toEqual({ kind: 'section', index: 3 })
    expect(parseZeile('orphan:0')).toEqual({ kind: 'orphan', index: 0 })
  })

  it('weist alles andere ab', () => {
    for (const z of ['section:-1', 'abschnitt:1', 'field:', 'section:1a', 'title']) {
      expect(() => parseZeile(z)).toThrow(TranslationInputError)
    }
  })
})

describe('wendeErsetzungenAn', () => {
  const text = 'Die Gespräche landeten in einer Sackgasse. Eine Sackgasse ist kein Ende.'

  it('ersetzt ein eindeutiges Vorkommen', () => {
    expect(wendeErsetzungenAn(text, [{ alt: 'landeten in einer Sackgasse', neu: 'gerieten ins Stocken' }])).toBe(
      'Die Gespräche gerieten ins Stocken. Eine Sackgasse ist kein Ende.',
    )
  })

  it('mehrdeutig nur mit alle: true', () => {
    expect(() => wendeErsetzungenAn(text, [{ alt: 'Sackgasse', neu: 'Stillstand' }])).toThrow(/2-mal/)
    expect(wendeErsetzungenAn(text, [{ alt: 'Sackgasse', neu: 'Stillstand', alle: true }])).not.toContain('Sackgasse')
  })

  it('nicht gefunden ist ein Fehler', () => {
    expect(() => wendeErsetzungenAn(text, [{ alt: 'Einbahnstraße', neu: 'x' }])).toThrow(/Nicht gefunden/)
  })
})

describe('spracheKompakt', () => {
  const l: LocaleState = {
    locale: 'de',
    jobStatus: 'done',
    counts: { machine: 1, manual: 1, outdated: 0, missing: 0 },
    orphans: [{ index: 4, value: 'alt', by: 'm@example.org', at: '2026-12-01' }],
    rows: [
      { id: 'field:title', kind: 'field', fieldKey: 'title', label: 'Titel', original: 'Title', translation: 'Titel', machine: null, status: 'machine' },
      { id: 'section:0', kind: 'section', fieldKey: 'markdown', sectionIndex: 0, label: 'Abschnitt 1', original: 'A', translation: 'B', machine: 'C', status: 'manual', manual: { by: 'm@example.org', at: '2026-12-01' } },
    ],
  }

  it('nennt Zeilen, Korrekturen und verwaiste Eintraege', () => {
    const out = spracheKompakt(l, { nurAuffaelliges: false, ohneOriginal: false }) as { zeilen: Array<Record<string, unknown>>; verwaist: Array<{ zeile: string }> }
    expect(out.zeilen).toHaveLength(2)
    expect(out.zeilen[1]).toMatchObject({ zeile: 'section:0', status: 'manual', maschinell: 'C', korrigiert: { von: 'm@example.org' } })
    expect(out.verwaist[0].zeile).toBe('orphan:4')
  })

  it('nurAuffaelliges und ohneOriginal kuerzen die Antwort', () => {
    const out = spracheKompakt(l, { nurAuffaelliges: true, ohneOriginal: true }) as { zeilen: unknown[] }
    expect(out.zeilen).toHaveLength(0)
    const voll = spracheKompakt(l, { nurAuffaelliges: false, ohneOriginal: true }) as { zeilen: Array<Record<string, unknown>> }
    expect('original' in voll.zeilen[0]).toBe(false)
  })
})
