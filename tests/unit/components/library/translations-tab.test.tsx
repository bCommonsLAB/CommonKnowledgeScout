// @vitest-environment jsdom

/**
 * Reiter „Uebersetzungen": zeigt Original und Uebersetzung je Feld und Abschnitt,
 * meldet Korrekturen nach oben und laesst Mitglieder ohne Schreibrecht nur lesen.
 */

import { describe, it, expect, afterEach, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { TranslationsTab } from '@/components/library/job-report-tab/translations/translations-tab'
import { countAttention, type DocTranslationsHandle } from '@/hooks/library/job-report-tab/use-doc-translations'
import type { DocTranslationsState } from '@/lib/doc-translations/types'

afterEach(() => cleanup())

function state(canEdit: boolean): DocTranslationsState {
  return {
    exists: true,
    sourceLocale: 'en',
    viewType: 'website',
    canEdit,
    locales: [
      {
        locale: 'de',
        jobStatus: 'done',
        counts: { machine: 1, manual: 0, outdated: 1, missing: 0 },
        orphans: [],
        rows: [
          { id: 'field:title', kind: 'field', fieldKey: 'title', label: 'Titel', original: 'Shaping the transition', translation: 'Den Wandel gestalten', machine: null, status: 'machine' },
          { id: 'section:0', kind: 'section', fieldKey: 'markdown', sectionIndex: 0, label: 'Abschnitt „Start“', original: 'The talks hit a wall.', translation: 'Sackgasse.', machine: null, status: 'outdated' },
        ],
      },
      { locale: 'it', jobStatus: 'missing', counts: { machine: 0, manual: 0, outdated: 0, missing: 2 }, orphans: [], rows: [] },
    ],
  }
}

function handle(canEdit: boolean, act = vi.fn(async () => true)): DocTranslationsHandle {
  const s = state(canEdit)
  return { state: s, loading: false, error: null, busy: null, attention: countAttention(s), reload: async () => undefined, act }
}

describe('TranslationsTab', () => {
  it('zeigt Sprachen, Felder und Abschnitte der ersten Sprache', () => {
    render(<TranslationsTab handle={handle(true)} />)
    expect(screen.getByText('Shaping the transition')).toBeTruthy()
    expect(screen.getByText('Abschnitt „Start“')).toBeTruthy()
    expect(screen.getByText('Italiano')).toBeTruthy()
    expect(screen.getByText('1 überholt')).toBeTruthy()
  })

  it('Korrektur eines Abschnitts geht als save mit dem Abschnitts-Ziel nach oben', async () => {
    const act = vi.fn(async () => true)
    render(<TranslationsTab handle={handle(true, act)} />)
    fireEvent.click(screen.getAllByText('Korrigieren')[1])
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ins Stocken geraten.' } })
    fireEvent.click(screen.getByText('Speichern'))
    await waitFor(() => expect(act).toHaveBeenCalledWith('de', 'save', { kind: 'section', index: 0 }, 'Ins Stocken geraten.'))
  })

  it('ueberholte Fassung behalten und Sprache neu uebersetzen', () => {
    const act = vi.fn(async () => true)
    render(<TranslationsTab handle={handle(true, act)} />)
    fireEvent.click(screen.getByText('Fassung behalten'))
    expect(act).toHaveBeenCalledWith('de', 'keep', { kind: 'section', index: 0 })
    fireEvent.click(screen.getByText('Deutsch neu übersetzen'))
    expect(act).toHaveBeenCalledWith('de', 'retranslate')
  })

  it('ohne Schreibrecht: nur lesen', () => {
    render(<TranslationsTab handle={handle(false)} />)
    expect(screen.queryByText('Korrigieren')).toBeNull()
    expect(screen.queryByText('Deutsch neu übersetzen')).toBeNull()
  })

  it('zaehlt, was Aufmerksamkeit braucht, und nennt Lade-Fehler', () => {
    expect(countAttention(state(true))).toBe(1)
    render(<TranslationsTab handle={{ ...handle(true), state: null, error: 'HTTP 500' }} />)
    expect(screen.getByText(/HTTP 500/)).toBeTruthy()
  })
})

describe('TranslationsTab: Sprung aus der Story-Vorschau', () => {
  it('waehlt die Sprache und oeffnet die Zeile zum Korrigieren', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    render(<TranslationsTab handle={handle(true)} focus={{ locale: 'de', rowId: 'section:0', nonce: 1 }} />)
    await waitFor(() => expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('Sackgasse.'))
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
  })
})
