// @vitest-environment jsdom
/**
 * Die eigene Instanz mit frischer Anmeldung (Befund 22.12.2026: 404 an der
 * Prompt-Info, weil der Sitzungs-Token im Cookie abgelaufen war).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { SAME_ORIGIN_API } from '@ks/api-client'

const h = vi.hoisted(() => ({ mode: 'clerk', isSignedIn: true, getToken: vi.fn() }))
vi.mock('@/lib/auth/client', () => ({
  useAuthMode: () => h.mode,
  useAuth: () => ({ isSignedIn: h.isSignedIn, getToken: h.getToken }),
}))

import { useAngemeldeteInstanz } from '@/hooks/use-angemeldete-instanz'

const fetchMock = vi.fn()

beforeEach(() => {
  h.mode = 'clerk'
  h.isSignedIn = true
  h.getToken.mockReset().mockResolvedValue('frisch')
  fetchMock.mockReset().mockResolvedValue(new Response('{}'))
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('useAngemeldeteInstanz', () => {
  it('holt je Anfrage den Token und behaelt Methode und Koepfe', async () => {
    const { result } = renderHook(() => useAngemeldeteInstanz())
    await result.current.fetch('/api/x', { method: 'POST', headers: { 'Content-Type': 'application/json' } })
    h.getToken.mockResolvedValue('neuer')
    await result.current.fetch('/api/y')
    const [pfad, init] = fetchMock.mock.calls[0]
    expect(pfad).toBe('/api/x')
    expect(init.method).toBe('POST')
    expect(init.headers.get('Content-Type')).toBe('application/json')
    expect(init.headers.get('Authorization')).toBe('Bearer frisch')
    expect(fetchMock.mock.calls[1][1].headers.get('Authorization')).toBe('Bearer neuer')
  })

  it('bleibt ueber Renderings dieselbe Instanz (Effekte haengen daran)', () => {
    const { result, rerender } = renderHook(() => useAngemeldeteInstanz())
    const erste = result.current
    rerender()
    expect(result.current).toBe(erste)
  })

  it('ohne Anmeldung und im Modus lokal: die schlichte Instanz', () => {
    h.isSignedIn = false
    expect(renderHook(() => useAngemeldeteInstanz()).result.current).toBe(SAME_ORIGIN_API)
    h.isSignedIn = true
    h.mode = 'lokal'
    expect(renderHook(() => useAngemeldeteInstanz()).result.current).toBe(SAME_ORIGIN_API)
  })

  it('Sitzung zu Ende: Anfrage ohne Kopf, mit Warnung', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    h.getToken.mockResolvedValue(null)
    await renderHook(() => useAngemeldeteInstanz()).result.current.fetch('/api/x')
    expect(fetchMock).toHaveBeenCalledWith('/api/x', undefined)
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})
