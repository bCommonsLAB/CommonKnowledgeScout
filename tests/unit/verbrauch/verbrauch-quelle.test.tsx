// @vitest-environment jsdom

/**
 * Verbrauchsseite fuer jede Library (Owner 04.12.2026): Die Ansicht kennt zwei
 * Einstiege. Oeffentlich findet sie die Library ueber das Kuerzel und die
 * oeffentliche Schnittstelle; im Archiv (`/library/verbrauch`) ist die aktive
 * Library schon bekannt — dann darf KEIN Aufruf an `/api/public/libraries`
 * gehen, denn der scheitert bei nicht oeffentlichen Libraries mit 403.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { cleanup, render, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { NuqsTestingAdapter } from 'nuqs/adapters/testing'
import type { ReactNode } from 'react'

const h = vi.hoisted(() => ({ fetch: vi.fn(), angemeldet: true }))

vi.mock('@ks/api-client', () => ({
  useSessionHeaders: () => ({}),
}))
vi.mock('@/lib/auth/client', () => ({ useUser: () => ({ isLoaded: true, isSignedIn: h.angemeldet }) }))
// Wie die Instanz den Sitzungs-Token mitschickt, prueft `use-angemeldete-instanz.test.tsx`.
vi.mock('@/hooks/use-angemeldete-instanz', () => ({ useAngemeldeteInstanz: () => ({ fetch: h.fetch }) }))
vi.mock('@ks/i18n/react', async () => {
  const { t } = await vi.importActual<typeof import('@ks/i18n')>('@ks/i18n')
  return { useTranslation: () => ({ locale: 'de', t: (key: string, params?: Record<string, string | number>) => t('de', key, params) }) }
})
// Die Reiter laden eigene Daten; hier zaehlt nur der Kopf der Ansicht.
vi.mock('@/components/library/verbrauch/verbrauch-ueberblick', () => ({ VerbrauchUeberblick: () => null }))

import { useVerbrauchLibrary, type VerbrauchQuelle } from '@/components/library/verbrauch/use-verbrauch'
import { VerbrauchAnsicht } from '@/components/library/verbrauch/verbrauch-ansicht'

function mitQuery(): (props: { children: ReactNode }) => ReactNode {
  // gcTime Infinity: Nach dem Abbau plant React Query sonst einen 5-Minuten-Timer,
  // der den Test-Worker offen haelt — der Lauf endet dann nicht.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  return function Wrapper({ children }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

const ARCHIV: VerbrauchQuelle = { art: 'library', libraryId: 'lib-privat', label: 'Privates Archiv' }
const OEFFENTLICH: VerbrauchQuelle = { art: 'slug', slug: 'klimarat' }

describe('useVerbrauchLibrary', () => {
  beforeEach(() => h.fetch.mockReset())

  it('Archiv-Einstieg: nimmt die bekannte Library, ohne die oeffentliche Schnittstelle zu fragen', async () => {
    const { result } = renderHook(() => useVerbrauchLibrary(ARCHIV), { wrapper: mitQuery() })
    await waitFor(() => expect(result.current.data).toEqual({ id: 'lib-privat', label: 'Privates Archiv' }))
    expect(h.fetch).not.toHaveBeenCalled()
  })

  it('Oeffentlicher Einstieg: fragt die oeffentliche Schnittstelle nach dem Kuerzel', async () => {
    h.fetch.mockResolvedValue(new Response(JSON.stringify({ library: { id: 'lib-k', label: 'Klimarat' } }), { status: 200 }))
    const { result } = renderHook(() => useVerbrauchLibrary(OEFFENTLICH), { wrapper: mitQuery() })
    await waitFor(() => expect(result.current.data).toEqual({ id: 'lib-k', label: 'Klimarat' }))
    expect(h.fetch).toHaveBeenCalledWith('/api/public/libraries/klimarat', { cache: 'no-store' })
    expect(h.fetch).toHaveBeenCalledTimes(1)
  })

  it('nicht oeffentliche Library: Angemeldete finden sie ueber explore-by-slug', async () => {
    h.fetch
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Library nicht gefunden' }), { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ library: { id: 'lib-k', label: 'Klimarat' } }), { status: 200 }))
    const { result } = renderHook(() => useVerbrauchLibrary(OEFFENTLICH), { wrapper: mitQuery() })
    await waitFor(() => expect(result.current.data).toEqual({ id: 'lib-k', label: 'Klimarat' }))
    expect(h.fetch).toHaveBeenLastCalledWith('/api/library/explore-by-slug/klimarat', { cache: 'no-store' })
  })

  it('nicht oeffentliche Library ohne Anmeldung: Fehler, kein zweiter Aufruf', async () => {
    h.angemeldet = false
    h.fetch.mockResolvedValue(new Response(JSON.stringify({ error: 'Library nicht gefunden' }), { status: 404 }))
    const { result } = renderHook(() => useVerbrauchLibrary(OEFFENTLICH), { wrapper: mitQuery() })
    await waitFor(() => expect(result.current.error?.message).toBe('Library nicht gefunden'))
    expect(h.fetch).toHaveBeenCalledTimes(1)
    h.angemeldet = true
  })
})

describe('VerbrauchAnsicht: Zurueck-Link je Einstieg', () => {
  beforeEach(() => h.fetch.mockReset())
  afterEach(cleanup)

  it('Archiv-Einstieg fuehrt zurueck ins Archiv und nennt die Library', () => {
    const { container } = render(
      <NuqsTestingAdapter searchParams="">
        <VerbrauchAnsicht quelle={ARCHIV} />
      </NuqsTestingAdapter>,
      { wrapper: mitQuery() },
    )
    const zurueck = container.querySelector('a')
    expect(zurueck?.getAttribute('href')).toBe('/library')
    expect(zurueck?.textContent).toContain('Zurück zu Privates Archiv')
  })

  it('Oeffentlicher Einstieg fuehrt zurueck zur Galerie unter dem Kuerzel', async () => {
    h.fetch.mockResolvedValue(new Response(JSON.stringify({ library: { id: 'lib-k', label: 'Klimarat' } }), { status: 200 }))
    const { container } = render(
      <NuqsTestingAdapter searchParams="">
        <VerbrauchAnsicht quelle={OEFFENTLICH} />
      </NuqsTestingAdapter>,
      { wrapper: mitQuery() },
    )
    const zurueck = container.querySelector('a')
    expect(zurueck?.getAttribute('href')).toBe('/explore/klimarat')
    await waitFor(() => expect(zurueck?.textContent).toContain('Zurück zu Klimarat'))
  })
})
