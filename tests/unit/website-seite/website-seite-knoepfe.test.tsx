// @vitest-environment jsdom

/** Welle BR4: Knoepfe sind fuer Leserinnen unsichtbar; Co-Creator pruefen und veroeffentlichen. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { WebsiteSeiteKnoepfe } from '@/components/library/website-seite/website-seite-knoepfe'

function antwort(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('WebsiteSeiteKnoepfe', () => {
  it('Leserin (darf false): keine Knoepfe', async () => {
    const fetchMock = vi.fn(() => antwort({ darf: false }))
    vi.stubGlobal('fetch', fetchMock)
    render(<WebsiteSeiteKnoepfe libraryId="lib-1" sourceId="q1" />)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(screen.queryByText('Seite prüfen')).toBeNull()
    expect(screen.queryByText('Seite veröffentlichen')).toBeNull()
  })

  it('Co-Creator: Pruefen zeigt Befunde im Klartext', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => url.endsWith('/rechte')
      ? antwort({ darf: true })
      : antwort({ fehler: ['Bild "x.jpg" fehlt'], warnungen: [], bilder: [], publiziert: null, veroeffentlichbar: false })))
    render(<WebsiteSeiteKnoepfe libraryId="lib-1" sourceId="q1" />)
    await userEvent.click(await screen.findByText('Seite prüfen'))
    expect(await screen.findByText('Bild "x.jpg" fehlt')).toBeTruthy()
  })

  it('Veroeffentlichen zeigt den Link auf die Seite', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => url.endsWith('/rechte')
      ? antwort({ darf: true })
      : antwort({ stand: 'veroeffentlicht', zeile: {}, bilderVeroeffentlicht: ['hero.jpg'], adresse: '/explore/klima', hinweis: null })))
    render(<WebsiteSeiteKnoepfe libraryId="lib-1" sourceId="q1" />)
    await userEvent.click(await screen.findByText('Seite veröffentlichen'))
    const link = await screen.findByRole('link', { name: /Seite ansehen/ })
    expect(link.getAttribute('href')).toBe('/explore/klima')
    expect(screen.getByText('So sehen es Fremde').getAttribute('href')).toBe('/explore/klima?ansicht=fremde')
    expect(screen.getByText(/hero\.jpg/)).toBeTruthy()
  })

  it('Abbruch (422) nennt den Grund und bietet bei reinen Warnungen „trotzdem“ an', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => url.endsWith('/rechte')
      ? antwort({ darf: true })
      : antwort({ stand: 'abgebrochen', grund: 'Warnungen — korrigieren', pruefung: { fehler: [], warnungen: ['w'], bilder: [], publiziert: null } }, 422)))
    render(<WebsiteSeiteKnoepfe libraryId="lib-1" sourceId="q1" />)
    await userEvent.click(await screen.findByText('Seite veröffentlichen'))
    expect(await screen.findByText(/Nicht veröffentlicht: Warnungen/)).toBeTruthy()
    expect(screen.getByText('Trotz Warnungen veröffentlichen')).toBeTruthy()
  })
})
