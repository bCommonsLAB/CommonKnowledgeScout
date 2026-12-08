/**
 * @fileoverview Ersatz fuer `@clerk/nextjs` im Build ohne Anmeldung (Welle L7)
 *
 * Dieselben Namen, die `src/lib/auth/` daraus holt; jede Funktion scheitert
 * laut (siehe `./fehlt`). Welche Namen hier stehen muessen, prueft
 * `tests/unit/auth/ohne-clerk.test.ts` gegen die Importe im Quelltext.
 */
import { fehlt } from './fehlt'

export const ClerkProvider = fehlt('ClerkProvider')
export const useAuth = fehlt('useAuth')
export const useUser = fehlt('useUser')
export const SignIn = fehlt('SignIn')
export const SignInButton = fehlt('SignInButton')
export const SignOutButton = fehlt('SignOutButton')
export const SignUp = fehlt('SignUp')
export const SignedIn = fehlt('SignedIn')
export const SignedOut = fehlt('SignedOut')
export const UserButton = fehlt('UserButton')
