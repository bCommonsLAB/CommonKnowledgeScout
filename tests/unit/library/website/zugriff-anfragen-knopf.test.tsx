// @vitest-environment jsdom

/**
 * BR8, Owner-Entscheid 22.12.2026 (Punkt 6): Im Hinweis der Link-Sicht sehen
 * Anonyme „Anmelden", angemeldete Nicht-Mitglieder „Zugriff anfragen" bzw.
 * „Anfrage gestellt". Der Knopf nutzt den bestehenden Ablauf
 * (`access-check`, `access-request`).
 */
import * as React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const h = vi.hoisted(() => ({ signedIn: false }))
vi.mock('@ks/i18n/react', () => ({ useTranslation: () => ({ t: (k: string) => k, locale: 'de' }) }))
vi.mock('@/lib/auth/client', () => ({
  useUser: () => ({ isSignedIn: h.signedIn }),
  SignInButton: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

import { ZugriffAnfragenKnopf, zustandAusStatus } from '@/components/library/website/zugriff-anfragen-knopf'
import { useLinkSichtSeiten } from '@/components/library/website/website-link-sicht'

function antwort(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

function Slot({ nurWebsite }: { nurWebsite: boolean }) {
  const seiten = useLinkSichtSeiten(nurWebsite, '/explore/wir-raum', 'lib-1')
  if (!seiten) return <p>keine Link-Sicht</p>
  return <div>{seiten.anmelden}</div>
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); h.signedIn = false })

describe('zustandAusStatus', () => {
  it('ordnet die Antworten von access-check zu', () => {
    expect(zustandAusStatus({ hasAccess: false })).toEqual({ art: 'anfragbar', sendet: false })
    expect(zustandAusStatus({ hasAccess: false, status: 'rejected' })).toEqual({ art: 'anfragbar', sendet: false })
    expect(zustandAusStatus({ hasAccess: false, status: 'pending' })).toEqual({ art: 'gestellt' })
    expect(zustandAusStatus({ hasAccess: true })).toEqual({ art: 'zugang' })
    expect(zustandAusStatus({ hasAccess: false, rateLimited: true, message: 'zu viele' })).toEqual({ art: 'fehler', meldung: 'zu viele' })
  })
})

describe('Slot im Hinweis', () => {
  it('ohne Link-Sicht: nichts', () => {
    render(<Slot nurWebsite={false} />)
    expect(screen.getByText('keine Link-Sicht')).toBeTruthy()
  })

  it('anonym: Anmelden, kein access-check', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<Slot nurWebsite />)
    expect(screen.getByText('explore.anmelden')).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('angemeldet ohne Teilnahme: Zugriff anfragen, danach Anfrage gestellt', async () => {
    h.signedIn = true
    const fetchMock = vi.fn((url: string) => url.endsWith('/access-check')
      ? antwort({ hasAccess: false, message: 'Kein Zugriff' })
      : antwort({ success: true }))
    vi.stubGlobal('fetch', fetchMock)
    render(<Slot nurWebsite />)
    await userEvent.click(await screen.findByText('explore.zugriffAnfragen'))
    expect(await screen.findByText('explore.anfrageGestellt')).toBeTruthy()
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toContain('/api/libraries/lib-1/access-request')
    expect(screen.queryByText('explore.anmelden')).toBeNull()
  })

  it('Anfrage schon offen: Anfrage gestellt, ohne Knopf zum Senden', async () => {
    h.signedIn = true
    vi.stubGlobal('fetch', vi.fn(() => antwort({ hasAccess: false, status: 'pending' })))
    render(<Slot nurWebsite />)
    const knopf = await screen.findByText('explore.anfrageGestellt')
    expect((knopf.closest('button') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByText('explore.zugriffAnfragen')).toBeNull()
  })

  it('Fehler beim Anfragen wird angezeigt, nicht verschluckt', async () => {
    h.signedIn = true
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn((url: string) => url.endsWith('/access-check')
      ? antwort({ hasAccess: false })
      : antwort({ error: 'Library nicht gefunden' }, 404)))
    render(<ZugriffAnfragenKnopf libraryId="lib-1" />)
    await userEvent.click(await screen.findByText('explore.zugriffAnfragen'))
    await waitFor(() => expect(screen.getByText('Library nicht gefunden')).toBeTruthy())
  })
})
