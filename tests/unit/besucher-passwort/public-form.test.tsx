// @vitest-environment jsdom

/**
 * Das GANZE Formular „Veröffentlichung" rendern (Befund 23.12.2026: Das
 * Passwortfeld lag im FormControl eines anderen Schalters, die Seite stuerzte
 * mit „React.Children.only" ab; der Test des Einzelfelds sah das nicht).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider } from 'jotai'

const h = vi.hoisted(() => ({ libraries: [] as unknown[] }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('@/hooks/use-safe-user', () => ({ useSafeUser: () => ({ user: { id: 'u', primaryEmailAddress: { emailAddress: 'owner@example.org' } }, isLoaded: true }) }))
vi.mock('@/components/library/library-verification-warning', () => ({ LibraryVerificationWarning: () => null }))
vi.mock('@ks/shell/react', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useLibraries: () => h.libraries, useSetLibraries: () => vi.fn(), useActiveLibraryId: () => 'lib-1',
}))

import { PublicForm } from '@/components/settings/public/public-form'

function start(pub: Record<string, unknown>) {
  h.libraries = [{
    id: 'lib-1', label: 'Lib', type: 'local', path: '', isEnabled: true,
    config: { publicPublishing: { slugName: 'lib-a', publicName: 'Lib A', description: 'Eine Beschreibung der Library', isPublic: true, ...pub } },
  }]
  return render(<Provider><PublicForm /></Provider>)
}
const schalter = (name: string | RegExp) => screen.getByRole('switch', { name }) as HTMLButtonElement
const STARTSEITE = /Startseite anzeigen|Homepage/i
const FREIGABE = /Zugriff nur für freigegebene Benutzer/

let gesendet: Record<string, unknown> | null
beforeEach(() => {
  gesendet = null
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT' && url.endsWith('/public')) gesendet = JSON.parse(String(init.body))
    return new Response(JSON.stringify(init?.method === 'PUT' ? { success: true } : []), { status: 200 })
  }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('PublicForm', () => {
  it.each([
    ['nicht oeffentlich', { isPublic: false }],
    ['oeffentlich', {}],
    ['mit Freigabe', { requiresAuth: true }],
    ['mit Website', { siteEnabled: true }],
    ['mit Passwort', { passwordProtected: true, passwordSet: true, showOnHomepage: false }],
  ])('rendert %s ohne Absturz', (_name, pub) => {
    start(pub)
    expect(screen.getAllByRole('switch').length).toBeGreaterThan(0)
  })

  it('Passwort einschalten sperrt Startseite und Freigabe und wird gespeichert', async () => {
    start({ showOnHomepage: true })
    expect(schalter(STARTSEITE).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(schalter('Mit Passwort schützen'))
    expect(schalter(STARTSEITE).getAttribute('aria-checked')).toBe('false')
    expect(schalter(STARTSEITE).disabled).toBe(true)
    expect(schalter(FREIGABE).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Passwort'), { target: { value: 'sommerwiese' } })
    fireEvent.submit(document.querySelector('form') as HTMLFormElement)
    await waitFor(() => expect(gesendet).toMatchObject({ passwordProtected: true, password: 'sommerwiese', showOnHomepage: false }))
  })
})
