// @vitest-environment jsdom
/**
 * Art der Antwort im Dialog „Antworten anpassen" (Owner 01.12.2026): Der Abschnitt steht nur dort,
 * wo der Gastgeber Regelsaetze mit Bezeichnung hereinreicht; zur Wahl stehen sie und immer die
 * „Uebersicht mit Belegen". Die Wahl gilt wie alles im Dialog erst mit dem Speichern.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { TooltipProvider } from '@ks/ui'
import { PerspektiveDialog, type AntwortArtWahl, type PerspektivWahl } from '@ks/module-story/react'

vi.mock('@ks/i18n/react', () => ({ useTranslation: () => ({ t: (key: string) => key, locale: 'de' }) }))

afterEach(() => cleanup())

const WAHL: PerspektivWahl = { targetLanguage: 'de', character: ['undefined'], accessPerspective: ['undefined'], socialContext: 'undefined', llmModel: 'm' }
const ARTEN = [{ name: 'einladung', label: 'Einladung zu den Sitzungen', description: 'Ein Absatz je Sitzung.' }]
const UEBERSICHT = 'chat.perspectivePage.answerKindOverview'

function dialog(antwortArt?: AntwortArtWahl) {
  const onSpeichern = vi.fn()
  render(<TooltipProvider><PerspektiveDialog open onOpenChange={vi.fn()} wert={WAHL} onSpeichern={onSpeichern} antwortArt={antwortArt} /></TooltipProvider>)
  return { onSpeichern }
}

const gedrueckt = (text: string) => screen.getByText(text).closest('button')?.getAttribute('aria-pressed')

describe('PerspektiveDialog: Art der Antwort', () => {
  it('ohne Angabe oder ohne Regelsatz mit Bezeichnung gibt es den Abschnitt nicht', () => {
    dialog()
    expect(document.querySelector('[data-perspektive-antwortart]')).toBeNull()
    cleanup()
    dialog({ wert: null, arten: [], onWahl: vi.fn() })
    expect(document.querySelector('[data-perspektive-antwortart]')).toBeNull()
  })

  it('zeigt die Regelsaetze mit Bezeichnung und immer die Uebersicht; markiert ist die geltende Art', () => {
    dialog({ wert: 'einladung', arten: ARTEN, onWahl: vi.fn() })
    expect(screen.getByText('chat.perspectivePage.answerKindSectionTitle')).toBeTruthy()
    expect(gedrueckt('Einladung zu den Sitzungen')).toBe('true')
    expect(gedrueckt(UEBERSICHT)).toBe('false')
    // Die Erklaerung steht sichtbar in der Zeile, nicht nur im Tooltip.
    expect(screen.getByText('Ein Absatz je Sitzung.').closest('button')).toBe(screen.getByText('Einladung zu den Sitzungen').closest('button'))
    expect(screen.getByText('chat.perspectivePage.answerKindOverviewTooltip')).toBeTruthy()
  })

  it('ohne Regelsatz ist die Uebersicht markiert; eine Vorgabe ohne Bezeichnung markiert nichts', () => {
    dialog({ wert: null, arten: ARTEN, onWahl: vi.fn() })
    expect(gedrueckt(UEBERSICHT)).toBe('true')
    cleanup()
    dialog({ wert: 'intern', arten: ARTEN, onWahl: vi.fn() })
    expect(gedrueckt(UEBERSICHT)).toBe('false')
    expect(gedrueckt('Einladung zu den Sitzungen')).toBe('false')
  })

  it('die Wahl gilt erst mit dem Speichern; die Uebersicht meldet null', () => {
    const onWahl = vi.fn()
    const { onSpeichern } = dialog({ wert: 'einladung', arten: ARTEN, onWahl })
    fireEvent.click(screen.getByText(UEBERSICHT))
    expect(onWahl).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('chat.perspectivePage.saveButton'))
    expect(onWahl).toHaveBeenCalledWith(null)
    expect(onSpeichern).toHaveBeenCalledTimes(1)
  })

  it('unveraendert gespeichert meldet keine Art', () => {
    const onWahl = vi.fn()
    dialog({ wert: 'einladung', arten: ARTEN, onWahl })
    fireEvent.click(screen.getByText('chat.perspectivePage.saveButton'))
    expect(onWahl).not.toHaveBeenCalled()
  })
})
