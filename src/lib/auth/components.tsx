'use client'

/**
 * @fileoverview Anmelde-Bausteine der Anmelde-Schicht (Welle O1)
 *
 * Dieselben Namen und Props wie die Bausteine aus `@clerk/nextjs`.
 * - Modus `clerk`: rendert Clerks Baustein unveraendert.
 * - Modus `lokal`: Es gibt keine Anmeldung, der Besitzer ist immer angemeldet.
 *   `SignedIn` zeigt seinen Inhalt, `SignedOut` nichts; Anmelde-, Abmelde-
 *   und Nutzer-Knopf entfallen; die Seiten `/sign-in` und `/sign-up` sagen,
 *   dass diese Installation ohne Anmeldung laeuft.
 *
 * Welle O3 entscheidet, was die UI im lokalen Modus stattdessen zeigt.
 */

import type { ComponentProps } from 'react'
import {
  SignIn as ClerkSignIn,
  SignInButton as ClerkSignInButton,
  SignOutButton as ClerkSignOutButton,
  SignUp as ClerkSignUp,
  SignedIn as ClerkSignedIn,
  SignedOut as ClerkSignedOut,
  UserButton as ClerkUserButton,
} from '@clerk/nextjs'
import { useAuthMode } from './mode-context'

function NoSignInNeeded() {
  return (
    <p className="text-sm text-muted-foreground">
      Diese Installation läuft ohne Anmeldung: Wer sie öffnet, ist ihr Besitzer.
    </p>
  )
}

export function SignedIn(props: ComponentProps<typeof ClerkSignedIn>) {
  const mode = useAuthMode()
  switch (mode) {
    case 'clerk':
      return <ClerkSignedIn {...props} />
    case 'lokal':
      return <>{props.children}</>
  }
}

export function SignedOut(props: ComponentProps<typeof ClerkSignedOut>) {
  const mode = useAuthMode()
  switch (mode) {
    case 'clerk':
      return <ClerkSignedOut {...props} />
    case 'lokal':
      return null
  }
}

export function SignInButton(props: ComponentProps<typeof ClerkSignInButton>) {
  const mode = useAuthMode()
  switch (mode) {
    case 'clerk':
      return <ClerkSignInButton {...props} />
    case 'lokal':
      return null
  }
}

export function SignOutButton(props: ComponentProps<typeof ClerkSignOutButton>) {
  const mode = useAuthMode()
  switch (mode) {
    case 'clerk':
      return <ClerkSignOutButton {...props} />
    case 'lokal':
      return null
  }
}

export function UserButton(props: ComponentProps<typeof ClerkUserButton>) {
  const mode = useAuthMode()
  switch (mode) {
    case 'clerk':
      return <ClerkUserButton {...props} />
    case 'lokal':
      return null
  }
}

export function SignIn(props: ComponentProps<typeof ClerkSignIn>) {
  const mode = useAuthMode()
  switch (mode) {
    case 'clerk':
      return <ClerkSignIn {...props} />
    case 'lokal':
      return <NoSignInNeeded />
  }
}

export function SignUp(props: ComponentProps<typeof ClerkSignUp>) {
  const mode = useAuthMode()
  switch (mode) {
    case 'clerk':
      return <ClerkSignUp {...props} />
    case 'lokal':
      return <NoSignInNeeded />
  }
}
