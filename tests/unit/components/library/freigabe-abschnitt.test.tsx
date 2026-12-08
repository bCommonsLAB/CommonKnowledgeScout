// @vitest-environment jsdom

/**
 * E16/F1: Abschnitt „Freigabe der Datei" im Dialog „Aufbereiten & Publizieren".
 * Ohne Twin: Auswahl, „Intern" seit F3 waehlbar. Mit Twin: Anzeige mit
 * Hinweis; fehlt das Feld, steht die Bestandsregel da. Seit F4 ein Knopf
 * zum Wechsel (nur der andere Wert; zurueck auf öffentlich nur, wenn die
 * Mindest-Freigabe es erlaubt).
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { FreigabeAbschnitt } from '@/components/library/flow/pipeline-sheet/freigabe-abschnitt'
import { waehlbareFreigaben } from '@/lib/freigabe/freigabe'

const nichts = () => undefined
const wechsel = { libraryId: 'lib-1', sourceId: 'src-1', onGewechselt: nichts }

describe('FreigabeAbschnitt', () => {
  afterEach(() => cleanup())

  it('ohne Twin: zwei Knoepfe, oeffentlich gewaehlt, intern waehlbar (seit F3)', () => {
    render(
      <FreigabeAbschnitt
        stand={{ art: 'neu', mindest: 'oeffentlich', wahl: waehlbareFreigaben('oeffentlich') }}
        gewaehlt="oeffentlich"
        onChange={nichts}
        {...wechsel}
      />,
    )
    const knoepfe = screen.getAllByRole('radio')
    expect(knoepfe).toHaveLength(2)
    const oeffentlich = screen.getByRole('radio', { name: 'Öffentlich' })
    const intern = screen.getByRole('radio', { name: 'Intern' })
    expect(oeffentlich.getAttribute('aria-checked')).toBe('true')
    expect(intern.hasAttribute('disabled')).toBe(false)
  })

  it('mit Twin ohne Feld: Bestandsregel und Hinweis, keine Auswahl, Knopf auf Intern (F4)', () => {
    render(
      <FreigabeAbschnitt
        stand={{ art: 'bestehend', bestehend: { freigabe: 'oeffentlich', ausBestandsregel: true }, mindest: 'oeffentlich' }}
        gewaehlt="oeffentlich"
        onChange={nichts}
        {...wechsel}
      />,
    )
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    expect(screen.getByText(/nicht gesetzt, gilt als öffentlich/)).toBeTruthy()
    expect(screen.getByText(/mit dem ersten Twin gespeichert/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Auf „Intern“ stellen' })).toBeTruthy()
  })

  it('Online-Verhalten unveraendert: oeffentliche Datei ohne Klick → kein Aufruf des Wechsels', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    render(
      <FreigabeAbschnitt
        stand={{ art: 'bestehend', bestehend: { freigabe: 'oeffentlich', ausBestandsregel: false }, mindest: 'oeffentlich' }}
        gewaehlt="oeffentlich"
        onChange={nichts}
        {...wechsel}
      />,
    )
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })

  it('intern bei Mindest-Freigabe oeffentlich: Knopf zurueck auf Oeffentlich', () => {
    render(
      <FreigabeAbschnitt
        stand={{ art: 'bestehend', bestehend: { freigabe: 'intern', ausBestandsregel: false }, mindest: 'oeffentlich' }}
        gewaehlt="oeffentlich"
        onChange={nichts}
        {...wechsel}
      />,
    )
    expect(screen.getByRole('button', { name: 'Auf „Öffentlich“ stellen' })).toBeTruthy()
  })

  it('intern bei Mindest-Freigabe intern: kein Knopf, Begruendung (nur strenger)', () => {
    render(
      <FreigabeAbschnitt
        stand={{ art: 'bestehend', bestehend: { freigabe: 'intern', ausBestandsregel: false }, mindest: 'intern' }}
        gewaehlt="intern"
        onChange={nichts}
        {...wechsel}
      />,
    )
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.getByText(/zurück auf „Öffentlich“ geht nicht/)).toBeTruthy()
  })

  it('Fehler beim Lesen wird gezeigt, nicht verschluckt', () => {
    render(<FreigabeAbschnitt stand={{ art: 'fehler', fehler: 'Widersprüchliche Freigabe' }} gewaehlt="oeffentlich" onChange={nichts} {...wechsel} />)
    expect(screen.getByText(/Freigabe nicht lesbar: Widersprüchliche Freigabe/)).toBeTruthy()
  })
})
