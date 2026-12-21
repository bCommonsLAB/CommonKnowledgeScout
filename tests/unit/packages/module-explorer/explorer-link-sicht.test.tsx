// @vitest-environment jsdom

/**
 * Welle BR8: Link-Sicht eines Wir-Raums im Explorer.
 * - Die oeffentliche Route meldet `nurWebsite`: Mit Slot `renderSiteOnly`
 *   (Explore-Seite der App) zeigt der Explorer nur die Seiten, nie die Galerie.
 * - Ohne Slot (Embed) laedt er die Link-Sicht nicht — ADR 0008: das Embed
 *   liefert ausschliesslich oeffentliche Inhalte.
 * - Angemeldete Teilnehmende bekommen die volle Sicht (`member`).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { Provider, createStore } from 'jotai'
import { SAME_ORIGIN_API } from '@ks/api-client'
import { ExplorerRoot, toClientLibrary } from '@ks/module-explorer/react'
import type { ExplorerLibraryPayload } from '@ks/module-explorer/react'

vi.mock('@ks/i18n/react', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'de' }),
}))

const linkSicht: ExplorerLibraryPayload = { id: 'wir-1', label: 'Wir-Raum', slugName: 'wir', siteEnabled: true, nurWebsite: true }

function stubFetch(routes: Record<string, { ok: boolean; status?: number; body?: unknown }>) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const treffer = Object.keys(routes).find((fragment) => url.includes(fragment))
    if (!treffer) throw new Error(`Unerwarteter Request im Test: ${url}`)
    const route = routes[treffer]
    return { ok: route.ok, status: route.status ?? (route.ok ? 200 : 404), json: async () => route.body ?? {} }
  }))
}

function renderRoot(props: Partial<React.ComponentProps<typeof ExplorerRoot>> = {}) {
  render(
    <Provider store={createStore()}>
      <ExplorerRoot
        slug="wir"
        viewer={{ isLoaded: true, isSignedIn: false }}
        instanz={SAME_ORIGIN_API}
        renderGallery={({ libraryId }) => <div data-testid="galerie">{libraryId}</div>}
        renderSignInPrompt={() => <button>anmelden</button>}
        {...props}
      />
    </Provider>,
  )
}

describe('ExplorerRoot — Link-Sicht (BR8)', () => {
  beforeEach(() => { vi.stubGlobal('console', { ...console, error: vi.fn(), warn: vi.fn() }) })
  afterEach(() => { cleanup(); vi.unstubAllGlobals() })

  it('zeigt anonym nur die Seiten, keine Galerie', async () => {
    stubFetch({ '/api/public/libraries/wir': { ok: true, body: { library: linkSicht } } })
    renderRoot({ renderSiteOnly: ({ libraryId }) => <div data-testid="seiten">{libraryId}</div> })
    await waitFor(() => expect(screen.getByTestId('seiten').textContent).toBe('wir-1'))
    expect(screen.queryByTestId('galerie')).toBeNull()
  })

  it('ohne Slot (Embed): nicht gefunden statt Link-Sicht', async () => {
    stubFetch({ '/api/public/libraries/wir': { ok: true, body: { library: linkSicht } } })
    renderRoot()
    await waitFor(() => expect(screen.getByText('explore.libraryNotFound')).toBeTruthy())
    expect(screen.queryByTestId('galerie')).toBeNull()
  })

  it('angemeldete Leserin: volle Sicht als Mitglied', async () => {
    stubFetch({
      '/api/public/libraries/wir': { ok: true, body: { library: linkSicht } },
      '/api/library/explore-by-slug/wir': { ok: true, body: { library: { ...linkSicht, nurWebsite: undefined, isPublic: false } } },
    })
    renderRoot({ viewer: { isLoaded: true, isSignedIn: true }, renderSiteOnly: () => <div data-testid="seiten" /> })
    await waitFor(() => expect(screen.getByTestId('galerie').textContent).toBe('wir-1'))
    expect(screen.queryByTestId('seiten')).toBeNull()
  })

  it('angemeldet ohne Teilnahme: weiter nur die Seiten', async () => {
    stubFetch({
      '/api/public/libraries/wir': { ok: true, body: { library: linkSicht } },
      '/api/library/explore-by-slug/wir': { ok: false, status: 403 },
    })
    renderRoot({ viewer: { isLoaded: true, isSignedIn: true }, renderSiteOnly: () => <div data-testid="seiten" /> })
    await waitFor(() => expect(screen.getByTestId('seiten')).toBeTruthy())
    expect(screen.queryByTestId('galerie')).toBeNull()
  })

  it('toClientLibrary markiert die Link-Sicht und meldet sie nicht als oeffentlich', () => {
    const pub = toClientLibrary(linkSicht, 'link').config?.publicPublishing
    expect(pub).toMatchObject({ isPublic: false, nurWebsite: true, siteLinkVisible: true })
    expect(toClientLibrary(linkSicht, 'member').config?.publicPublishing).not.toHaveProperty('nurWebsite')
  })
})
