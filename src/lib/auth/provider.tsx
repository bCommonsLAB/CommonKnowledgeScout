/**
 * @fileoverview Provider der Anmelde-Schicht (Welle O1, ADR 0013)
 *
 * Server-Komponente, ersetzt `ClerkProvider` in `src/app/layout.tsx`.
 * - Modus `clerk`: Clerks Server-`ClerkProvider` wie bisher, darin der Modus
 *   fuer die Browser-Hooks.
 * - Modus `lokal`: kein Clerk, nur der Modus fuer die Browser-Hooks.
 *
 * Bewusst KEIN `'use client'`: So bleibt `ClerkProvider` die Server-Fassung
 * aus `@clerk/nextjs`, wie vorher im Layout.
 */

import type { ReactNode } from 'react'
import { ClerkProvider } from '@clerk/nextjs'
import type { AuthMode } from './mode'
import { AuthModeProvider } from './mode-context'

export function AuthProvider({ mode, children }: { mode: AuthMode; children: ReactNode }) {
  switch (mode) {
    case 'clerk':
      return (
        <ClerkProvider>
          <AuthModeProvider mode="clerk">{children}</AuthModeProvider>
        </ClerkProvider>
      )
    case 'lokal':
      return <AuthModeProvider mode="lokal">{children}</AuthModeProvider>
  }
}
