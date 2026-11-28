// @vitest-environment jsdom

/**
 * `useLibraryConfig`: Steht die Library im Atom, muss die Konfig dieselben
 * oeffentlichen Angaben tragen wie die Antwort der Config-Route — sonst
 * fehlt der Verweis auf die Verbrauchsseite (Befund 28.11.2026).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

const libraries = vi.hoisted(() => ({ liste: [] as unknown[] }))
vi.mock('@ks/shell/react', () => ({ useLibraries: () => libraries.liste }))

import { useLibraryConfig } from '@/hooks/use-library-config'

const fetchMock = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  global.fetch = fetchMock as unknown as typeof fetch
})

describe('useLibraryConfig', () => {
  it('uebernimmt Slug und Teppich-Schalter aus dem Atom, ohne die Route zu fragen', async () => {
    libraries.liste = [
      { id: 'lib-1', label: 'Bibliothek', config: { chat: { maxChars: 500 }, publicPublishing: { slugName: 'beispiel', carpetEnabled: true } } },
    ]
    const { result } = renderHook(() => useLibraryConfig('lib-1'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.cfg?.publicPublishing).toEqual({ slugName: 'beispiel', carpetEnabled: true })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('laesst die oeffentlichen Angaben weg, wenn die Library keine hat', async () => {
    libraries.liste = [{ id: 'lib-2', label: 'Privat', config: { chat: { maxChars: 500 } } }]
    const { result } = renderHook(() => useLibraryConfig('lib-2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.cfg?.publicPublishing).toBeUndefined()
  })
})
