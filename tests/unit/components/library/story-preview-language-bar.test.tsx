// @vitest-environment jsdom

/** Sprachumschalter der Story-Vorschau: Sprache waehlen und zur Korrektur springen. */

import { describe, it, expect, afterEach, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { StoryPreviewLanguageBar } from '@/components/library/job-report-tab/translations/story-preview-language-bar'
import type { DocTranslationsState } from '@/lib/doc-translations/types'

afterEach(() => cleanup())

const ROW = { id: 'section:0', kind: 'section' as const, fieldKey: 'markdown', sectionIndex: 0, label: 'Abschnitt „Start“', original: 'A', translation: 'B', machine: null, status: 'outdated' as const }
const STATE: DocTranslationsState = {
  exists: true, sourceLocale: 'en', viewType: 'website', canEdit: true,
  locales: [{ locale: 'de', jobStatus: 'done', counts: { machine: 0, manual: 0, outdated: 1, missing: 0 }, orphans: [], rows: [ROW] }],
}

describe('StoryPreviewLanguageBar', () => {
  it('Original und Zielsprachen zur Wahl', () => {
    const onLocaleChange = vi.fn()
    render(<StoryPreviewLanguageBar state={STATE} locale={null} onLocaleChange={onLocaleChange} onCorrect={vi.fn()} untranslated={[]} rows={[]} />)
    fireEvent.click(screen.getByText('DE'))
    expect(onLocaleChange).toHaveBeenCalledWith('de')
    expect(screen.queryByText('Übersetzung korrigieren')).toBeNull()
  })

  it('springt zur Sprache und zur einzelnen Zeile, nennt Unuebersetztes', () => {
    const onCorrect = vi.fn()
    render(<StoryPreviewLanguageBar state={STATE} locale="de" onLocaleChange={vi.fn()} onCorrect={onCorrect} untranslated={['Kurzfassung']} rows={[ROW]} />)
    fireEvent.click(screen.getByText('Übersetzung korrigieren'))
    expect(onCorrect).toHaveBeenCalledWith('de')
    fireEvent.click(screen.getByText('Diesen Abschnitt korrigieren'))
    expect(onCorrect).toHaveBeenCalledWith('de', 'section:0')
    expect(screen.getByText(/Kurzfassung/)).toBeTruthy()
  })
})
