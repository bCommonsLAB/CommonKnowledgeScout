/**
 * @fileoverview Ersatz fuer `@clerk/nextjs/server` im Build ohne Anmeldung (Welle L7)
 *
 * Dieselben Namen, die `src/lib/auth/` daraus holt; jede Funktion scheitert
 * laut (siehe `./fehlt`). Welche Namen hier stehen muessen, prueft
 * `tests/unit/auth/ohne-clerk.test.ts` gegen die Importe im Quelltext.
 */
import { fehlt } from './fehlt'

export const auth = fehlt('auth')
export const currentUser = fehlt('currentUser')
export const getAuth = fehlt('getAuth')
export const clerkClient = fehlt('clerkClient')
export const clerkMiddleware = fehlt('clerkMiddleware')
