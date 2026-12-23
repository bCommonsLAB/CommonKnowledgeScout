// @vitest-environment jsdom

/** Besucher-Passwort im Explorer: Eingabe statt Inhalt, danach die Galerie; Mitglieder sehen sie nie. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider, createStore } from 'jotai'
import { SAME_ORIGIN_API } from '@ks/api-client'
import { ExplorerRoot } from '@ks/module-explorer/react'

vi.mock('@ks/i18n/react', () => ({ useTranslation: () => ({ t: (key: string) => key, locale: 'de' }) }))

const gesperrt = { id: 'lib-1', label: 'Entwurf', slugName: 'entwurf', passwordRequired: true }
const offen = { id: 'lib-1', label: 'Entwurf', slugName: 'entwurf' }
const antwort = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { 'Retry-After': '120' } })

function start(viewer = { isLoaded: true, isSignedIn: false }) {
  const wurzel = (v: typeof viewer) => (
    <Provider store={createStore()}>
      <ExplorerRoot slug="entwurf" viewer={v} instanz={SAME_ORIGIN_API}
        renderGallery={({ libraryId }) => <div data-testid="galerie">{libraryId}</div>}
        renderSignInPrompt={() => <button>anmelden</button>} />
    </Provider>
  )
  return render(wurzel(viewer))
}
const tippen = (text: string) => {
  fireEvent.change(screen.getByLabelText('explore.passwort'), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'explore.passwortOeffnen' }))
}

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('ExplorerRoot — Besucher-Passwort', () => {
  it('falsches Passwort meldet den Fehler, das richtige oeffnet die Galerie', async () => {
    let frei = false
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/zugang')) {
        frei = JSON.parse(String(init?.body)).password === 'sommerwiese'
        return antwort(frei ? 200 : 401)
      }
      return antwort(200, { library: frei ? offen : gesperrt })
    }))
    start()
    await waitFor(() => expect(screen.getByLabelText('explore.passwort')).toBeTruthy())
    expect(screen.queryByTestId('galerie')).toBeNull()
    tippen('falschfalsch')
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('explore.passwortFalsch'))
    tippen('sommerwiese')
    await waitFor(() => expect(screen.getByTestId('galerie').textContent).toBe('lib-1'))
  })

  it('Bremse: nennt die Wartezeit', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.endsWith('/zugang') ? antwort(429) : antwort(200, { library: gesperrt }))))
    start()
    await waitFor(() => screen.getByLabelText('explore.passwort'))
    tippen('sommerwiese')
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('explore.passwortWarten'))
  })

  it('Mitglied: keine Eingabe; solange die Anmeldung laedt, auch kein Aufblitzen', async () => {
    const f = vi.fn(async (url: string) => (url.includes('explore-by-slug') ? antwort(200, { library: offen }) : antwort(200, { library: gesperrt })))
    vi.stubGlobal('fetch', f)
    start({ isLoaded: false, isSignedIn: false })
    await waitFor(() => expect(f).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByLabelText('explore.passwort')).toBeNull()
    cleanup()
    start({ isLoaded: true, isSignedIn: true })
    await waitFor(() => expect(screen.getByTestId('galerie')).toBeTruthy())
    expect(screen.queryByLabelText('explore.passwort')).toBeNull()
  })
})
