// @vitest-environment jsdom

/**
 * BR8, Owner-Entscheid 22.12.2026 (Punkt 6; Tuerschild 25.12.2026): Auf dem Tuerschild steht „Zugang anfragen“;
 * anonym oeffnet er die Anmeldung und fuehrt auf die Seite zurueck, angemeldet stellt er
 * die Anfrage („Anfrage gestellt“). Der Knopf nutzt den bestehenden Ablauf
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
  SignInButton: ({ children, fallbackRedirectUrl }: { children: React.ReactNode; fallbackRedirectUrl?: string }) => <div data-testid="anmeldung" data-zurueck={fallbackRedirectUrl}>{children}</div>,
}))

import { ZugriffAnfragenKnopf, zustandAusStatus } from '@/components/library/website/zugriff-anfragen-knopf'
import { withNuqsTestingAdapter } from 'nuqs/adapters/testing'
import { useFremdeSicht } from '@/components/library/website/website-link-sicht'

function antwort(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

function Slot({ nurWebsite = true, isPublic = false }: { nurWebsite?: boolean; isPublic?: boolean }) {
  const sicht = useFremdeSicht({ nurWebsite, isPublic, libraryId: 'lib-1' })
  return <div data-testid="sicht" data-nur-seiten={sicht.nurSeiten} data-fremde={sicht.ansichtFremde}>{sicht.hinweis}{sicht.tuerschildKnopf}</div>
}
const zeigen = (el: React.ReactElement, searchParams = '') => render(el, { wrapper: withNuqsTestingAdapter({ searchParams }) })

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
  it('Teilnehmende: volle Seite, keine Vorschau', () => {
    zeigen(<Slot nurWebsite={false} />)
    expect(screen.getByTestId('sicht').dataset).toMatchObject({ nurSeiten: 'false', fremde: 'false' })
  })

  it('anonym: Zugang anfragen oeffnet die Anmeldung und fuehrt zurueck, kein access-check', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    window.history.replaceState(null, '', '/explore/wir-raum?site=kontakt')
    zeigen(<Slot />)
    expect(screen.getByText('explore.zugriffAnfragen')).toBeTruthy()
    expect(screen.getByTestId('anmeldung').dataset.zurueck).toBe('/explore/wir-raum?site=kontakt')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('Vorschau: Hinweisstreifen, Knopf nur zum Ansehen, im Wir-Raum ohne Wege in den Bestand', () => {
    zeigen(<Slot nurWebsite={false} />, '?ansicht=fremde')
    expect(screen.getByTestId('sicht').dataset).toMatchObject({ nurSeiten: 'true', fremde: 'true' })
    expect(screen.getByText('explore.ansichtFremde')).toBeTruthy()
    expect((screen.getByText('explore.zugriffAnfragen') as HTMLButtonElement).disabled).toBe(true)
    cleanup()
    zeigen(<Slot nurWebsite={false} isPublic />, '?ansicht=fremde')
    expect(screen.getByTestId('sicht').dataset.nurSeiten).toBe('false')
  })

  it('angemeldet ohne Teilnahme: Zugang anfragen, danach Anfrage gestellt', async () => {
    h.signedIn = true
    const fetchMock = vi.fn((url: string) => url.endsWith('/access-check')
      ? antwort({ hasAccess: false, message: 'Kein Zugriff' })
      : antwort({ success: true }))
    vi.stubGlobal('fetch', fetchMock)
    zeigen(<Slot />)
    await userEvent.click(await screen.findByText('explore.zugriffAnfragen'))
    expect(await screen.findByText('explore.anfrageGestellt')).toBeTruthy()
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toContain('/api/libraries/lib-1/access-request')
  })

  it('Anfrage schon offen: Anfrage gestellt, ohne Knopf zum Senden', async () => {
    h.signedIn = true
    vi.stubGlobal('fetch', vi.fn(() => antwort({ hasAccess: false, status: 'pending' })))
    zeigen(<Slot />)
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
