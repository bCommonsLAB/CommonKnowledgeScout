// @vitest-environment jsdom

/**
 * E16/F1: Abschnitt „Freigabe der Datei" im Dialog „Aufbereiten & Publizieren".
 * Ohne Twin: Auswahl, „Intern" bis F3 gesperrt mit Grund. Mit Twin: nur Anzeige
 * mit Hinweis; fehlt das Feld, steht die Bestandsregel da.
 */

import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { FreigabeAbschnitt } from '@/components/library/flow/pipeline-sheet/freigabe-abschnitt'
import { waehlbareFreigaben } from '@/lib/freigabe/freigabe'

const nichts = () => undefined

describe('FreigabeAbschnitt', () => {
  afterEach(() => cleanup())

  it('ohne Twin: zwei Knoepfe, oeffentlich gewaehlt, intern gesperrt mit Hinweis auf F3', () => {
    render(
      <FreigabeAbschnitt
        stand={{ art: 'neu', mindest: 'oeffentlich', wahl: waehlbareFreigaben('oeffentlich') }}
        gewaehlt="oeffentlich"
        onChange={nichts}
      />,
    )
    const knoepfe = screen.getAllByRole('radio')
    expect(knoepfe).toHaveLength(2)
    const oeffentlich = screen.getByRole('radio', { name: 'Öffentlich' })
    const intern = screen.getByRole('radio', { name: 'Intern' })
    expect(oeffentlich.getAttribute('aria-checked')).toBe('true')
    expect(intern.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/kommt mit einer späteren Welle \(F3\)/)).toBeTruthy()
  })

  it('mit Twin ohne Feld: Bestandsregel und Hinweis, keine Knoepfe', () => {
    render(
      <FreigabeAbschnitt
        stand={{ art: 'bestehend', bestehend: { freigabe: 'oeffentlich', ausBestandsregel: true } }}
        gewaehlt="oeffentlich"
        onChange={nichts}
      />,
    )
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    expect(screen.getByText(/nicht gesetzt, gilt als öffentlich/)).toBeTruthy()
    expect(screen.getByText(/mit dem ersten Twin gespeichert/)).toBeTruthy()
  })

  it('Fehler beim Lesen wird gezeigt, nicht verschluckt', () => {
    render(<FreigabeAbschnitt stand={{ art: 'fehler', fehler: 'Widersprüchliche Freigabe' }} gewaehlt="oeffentlich" onChange={nichts} />)
    expect(screen.getByText(/Freigabe nicht lesbar: Widersprüchliche Freigabe/)).toBeTruthy()
  })
})
