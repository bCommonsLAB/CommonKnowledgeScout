'use client'

/**
 * @fileoverview Anmelde-Modus im Browser (Welle O1)
 *
 * Der Browser kennt `KS_AUTH_MODE` nicht. `AuthProvider` (Server) liest den
 * Modus und reicht ihn hier herein; Hooks und Bausteine der Anmelde-Schicht
 * lesen ihn mit `useAuthMode()`.
 */

import { createContext, useContext, type ReactNode } from 'react'
import type { AuthMode } from './mode'

const AuthModeContext = createContext<AuthMode | null>(null)

/** Reicht den Modus vom Server herein. Nur `AuthProvider` setzt ihn. */
export function AuthModeProvider({ mode, children }: { mode: AuthMode; children: ReactNode }) {
  return <AuthModeContext.Provider value={mode}>{children}</AuthModeContext.Provider>
}

/**
 * Modus dieser Installation im Browser. Wirft ausserhalb von `AuthProvider` —
 * so wie Clerks Hooks ausserhalb von `ClerkProvider` werfen (darauf bauen
 * `useSafeUser` und `useSafeAuth`).
 */
export function useAuthMode(): AuthMode {
  const mode = useContext(AuthModeContext)
  if (mode === null) {
    throw new Error('Anmelde-Hooks brauchen <AuthProvider> (src/lib/auth/provider) in der Provider-Kette.')
  }
  return mode
}
