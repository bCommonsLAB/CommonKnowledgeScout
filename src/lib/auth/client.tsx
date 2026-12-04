'use client'

/**
 * @fileoverview Anmelde-Schicht fuer den Browser (Welle O1, ADR 0013)
 *
 * Dieselben Namen wie `@clerk/nextjs`, damit der Codemod nur den Importpfad
 * tauscht: `useUser`, `useAuth` und die Bausteine `SignInButton`,
 * `SignOutButton`, `SignedIn`, `SignedOut`, `UserButton`, `SignIn`, `SignUp`
 * (aus `./components`). Den Provider liefert `./provider` (Server-Komponente).
 *
 * - Modus `clerk`: die Hooks sind Clerks Hooks, unveraendert.
 * - Modus `lokal`: die Hooks liefern den festen lokalen Besitzer.
 * - Ausserhalb von `AuthProvider` werfen die Hooks (siehe `./mode-context`).
 */

import { useAuth as useClerkAuth, useUser as useClerkUser } from '@clerk/nextjs'
import { authCapabilities, type AuthCapabilities } from './capabilities'
import type { AuthMode } from './mode'
import { useAuthMode } from './mode-context'
import { LOCAL_OWNER_USE_AUTH, LOCAL_OWNER_USE_USER } from './local-owner'
import type { UseAuthResult, UseUserResult } from './types'

export {
  SignIn,
  SignInButton,
  SignOutButton,
  SignUp,
  SignedIn,
  SignedOut,
  UserButton,
} from './components'
export { useAuthMode } from './mode-context'
export type { AuthUser, UseAuthResult, UseUserResult } from './types'

interface AuthHooks {
  useUser: () => UseUserResult
  useAuth: () => UseAuthResult
}

const CLERK_HOOKS: AuthHooks = { useUser: useClerkUser, useAuth: useClerkAuth }
const LOKAL_HOOKS: AuthHooks = {
  useUser: () => LOCAL_OWNER_USE_USER,
  useAuth: () => LOCAL_OWNER_USE_AUTH,
}

function hooksFor(mode: AuthMode): AuthHooks {
  switch (mode) {
    case 'clerk':
      return CLERK_HOOKS
    case 'lokal':
      return LOKAL_HOOKS
  }
}

/** Faehigkeiten des Modus (z. B. „mehrere Nutzer"), fuer die UI ab Welle O3. */
export function useAuthCapabilities(): Readonly<AuthCapabilities> {
  return authCapabilities(useAuthMode())
}

/**
 * Der angemeldete Nutzer, wie Clerks `useUser()`. Der Modus steht fuer die
 * ganze Laufzeit fest; die Reihenfolge der Hooks aendert sich darum nie.
 */
export function useUser(): UseUserResult {
  return hooksFor(useAuthMode()).useUser()
}

/** Anmeldestatus, wie Clerks `useAuth()` (`isLoaded`, `isSignedIn`, `userId`). */
export function useAuth(): UseAuthResult {
  return hooksFor(useAuthMode()).useAuth()
}
