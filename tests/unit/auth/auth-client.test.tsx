// @vitest-environment jsdom
/**
 * Welle O1: Browser-Seite der Anmelde-Schicht.
 * - Modus clerk: Clerks Hooks und Bausteine, unveraendert.
 * - Modus lokal: fester Besitzer, immer angemeldet; keine Anmelde-Knoepfe.
 * - ausserhalb von AuthProvider: die Hooks werfen (wie Clerk ohne ClerkProvider).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, renderHook, screen } from '@testing-library/react'
import type { ReactNode } from 'react'

const clerk = vi.hoisted(() => ({
  useUser: vi.fn(() => ({ isLoaded: true, isSignedIn: false, user: null })),
  useAuth: vi.fn(() => ({ isLoaded: true, isSignedIn: false, userId: null })),
}))

vi.mock('@clerk/nextjs', () => ({
  useUser: clerk.useUser,
  useAuth: clerk.useAuth,
  SignedIn: ({ children }: { children: ReactNode }) => <div data-testid="clerk-signed-in">{children}</div>,
  SignedOut: ({ children }: { children: ReactNode }) => <div data-testid="clerk-signed-out">{children}</div>,
  SignInButton: ({ children }: { children: ReactNode }) => <div data-testid="clerk-sign-in-button">{children}</div>,
  SignOutButton: ({ children }: { children: ReactNode }) => <div data-testid="clerk-sign-out-button">{children}</div>,
  UserButton: () => <div data-testid="clerk-user-button" />,
  SignIn: () => <div data-testid="clerk-sign-in" />,
  SignUp: () => <div data-testid="clerk-sign-up" />,
}))

import {
  SignIn,
  SignInButton,
  SignedIn,
  SignedOut,
  UserButton,
  useAuth,
  useAuthCapabilities,
  useUser,
} from '@/lib/auth/client'
import { AuthModeProvider } from '@/lib/auth/mode-context'
import { LOCAL_OWNER_EMAIL } from '@/lib/auth/local-owner'
import type { AuthMode } from '@/lib/auth/mode'

const mitModus = (mode: AuthMode) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <AuthModeProvider mode={mode}>{children}</AuthModeProvider>
  }

afterEach(() => {
  cleanup()
  clerk.useUser.mockClear()
  clerk.useAuth.mockClear()
})

describe('Modus lokal', () => {
  const wrapper = mitModus('lokal')

  it('useUser() liefert den lokalen Besitzer, geladen und angemeldet', () => {
    const { result } = renderHook(() => useUser(), { wrapper })
    expect(result.current.isLoaded).toBe(true)
    expect(result.current.isSignedIn).toBe(true)
    expect(result.current.user?.primaryEmailAddress?.emailAddress).toBe(LOCAL_OWNER_EMAIL)
    expect(result.current.user?.emailAddresses[0]?.emailAddress).toBe(LOCAL_OWNER_EMAIL)
    expect(clerk.useUser).not.toHaveBeenCalled()
  })

  it('useAuth() meldet angemeldet, ohne Clerk', () => {
    const { result } = renderHook(() => useAuth(), { wrapper })
    expect(result.current).toMatchObject({ isLoaded: true, isSignedIn: true })
    expect(clerk.useAuth).not.toHaveBeenCalled()
  })

  it('bietet die Faehigkeit "mehrere Nutzer" nicht an', () => {
    const { result } = renderHook(() => useAuthCapabilities(), { wrapper })
    expect(result.current.multipleUsers).toBe(false)
  })

  it('SignedIn zeigt den Inhalt, SignedOut und die Knoepfe nichts', () => {
    render(
      <>
        <SignedIn><span data-testid="drinnen" /></SignedIn>
        <SignedOut><span data-testid="draussen" /></SignedOut>
        <SignInButton><button type="button">Anmelden</button></SignInButton>
        <UserButton />
      </>,
      { wrapper }
    )
    expect(screen.getByTestId('drinnen')).toBeTruthy()
    expect(screen.queryByTestId('draussen')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Anmelden' })).toBeNull()
    expect(screen.queryByTestId('clerk-user-button')).toBeNull()
  })

  it('die Anmeldeseite sagt, dass es keine Anmeldung gibt', () => {
    render(<SignIn />, { wrapper })
    expect(screen.getByText(/ohne Anmeldung/)).toBeTruthy()
    expect(screen.queryByTestId('clerk-sign-in')).toBeNull()
  })
})

describe('Modus clerk', () => {
  const wrapper = mitModus('clerk')

  it('useUser() und useAuth() sind Clerks Hooks', () => {
    const { result: user } = renderHook(() => useUser(), { wrapper })
    const { result: auth } = renderHook(() => useAuth(), { wrapper })
    expect(user.current).toEqual({ isLoaded: true, isSignedIn: false, user: null })
    expect(auth.current).toEqual({ isLoaded: true, isSignedIn: false, userId: null })
    expect(clerk.useUser).toHaveBeenCalled()
    expect(clerk.useAuth).toHaveBeenCalled()
  })

  it('bietet die Faehigkeit "mehrere Nutzer" an', () => {
    const { result } = renderHook(() => useAuthCapabilities(), { wrapper })
    expect(result.current.multipleUsers).toBe(true)
  })

  it('rendert Clerks Bausteine', () => {
    render(
      <>
        <SignedIn><span /></SignedIn>
        <SignedOut><span /></SignedOut>
        <SignInButton><span /></SignInButton>
        <UserButton />
        <SignIn />
      </>,
      { wrapper }
    )
    for (const id of ['clerk-signed-in', 'clerk-signed-out', 'clerk-sign-in-button', 'clerk-user-button', 'clerk-sign-in']) {
      expect(screen.getByTestId(id), id).toBeTruthy()
    }
  })
})

describe('ausserhalb von AuthProvider', () => {
  it('werfen die Hooks laut, wie Clerk ohne ClerkProvider', () => {
    const stumm = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(() => renderHook(() => useUser())).toThrow(/AuthProvider/)
    expect(() => renderHook(() => useAuth())).toThrow(/AuthProvider/)
    stumm.mockRestore()
    expect(clerk.useUser).not.toHaveBeenCalled()
  })
})
