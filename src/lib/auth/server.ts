/**
 * @fileoverview Anmelde-Schicht fuer den Server (Welle O1, ADR 0013)
 *
 * Dieselben Namen wie `@clerk/nextjs/server`, damit der Codemod nur den
 * Importpfad tauscht: `auth`, `currentUser`, `getAuth`, `clerkClient`, dazu
 * `clerkMiddleware` und `createRouteMatcher` fuer `src/middleware.ts`.
 *
 * - Modus `clerk`: reicht unveraendert an Clerk durch. Das Verhalten des
 *   Servers bleibt genau wie vorher.
 * - Modus `lokal`: liefert den festen lokalen Besitzer (`./local-owner`),
 *   ohne Clerk aufzurufen.
 * - Ohne `KS_AUTH_MODE` wirft jeder Aufruf (siehe `./mode`).
 *
 * Wer anfragt, wird weiter ueber die E-Mail identifiziert, nicht ueber die
 * User-ID (`getPreferredUserEmail` aus `./user-email`).
 */

import {
  auth as clerkAuth,
  clerkClient as clerkBackendClient,
  currentUser as clerkCurrentUser,
  getAuth as clerkGetAuth,
} from '@clerk/nextjs/server'
import { getAuthMode } from './mode'
import { LOCAL_OWNER_AUTH, LOCAL_OWNER_USER } from './local-owner'
import type { AuthState, AuthUser } from './types'

export { clerkMiddleware, createRouteMatcher } from './middleware'
export type { AuthState, AuthUser } from './types'

/** Anfrage, wie `getAuth` sie von Clerk erwartet (NextRequest oder Request) */
export type AuthRequest = Parameters<typeof clerkGetAuth>[0]

/** Anmeldung der laufenden Anfrage (Route-Handler, Server-Komponenten, Server-Actions). */
export async function auth(): Promise<AuthState> {
  const mode = getAuthMode()
  switch (mode) {
    case 'clerk':
      return clerkAuth()
    case 'lokal':
      return LOCAL_OWNER_AUTH
  }
}

/** Der angemeldete Nutzer oder `null`. */
export async function currentUser(): Promise<AuthUser | null> {
  const mode = getAuthMode()
  switch (mode) {
    case 'clerk':
      return clerkCurrentUser()
    case 'lokal':
      return LOCAL_OWNER_USER
  }
}

/** Anmeldung zu einer bestimmten Anfrage (Route-Handler mit `request`). */
export function getAuth(request: AuthRequest): AuthState {
  const mode = getAuthMode()
  switch (mode) {
    case 'clerk':
      return clerkGetAuth(request)
    case 'lokal':
      return LOCAL_OWNER_AUTH
  }
}

/**
 * Clerks Backend-Client (Nutzer-Metadaten, Nutzerliste). Gibt es nur im Modus
 * `clerk`; im Modus `lokal` gibt es keine fremden Nutzer zu verwalten, darum
 * wirft der Aufruf dort laut statt still nichts zu tun.
 */
export async function clerkClient(): ReturnType<typeof clerkBackendClient> {
  const mode = getAuthMode()
  switch (mode) {
    case 'clerk':
      return clerkBackendClient()
    case 'lokal':
      throw new Error(
        'clerkClient() steht im Modus "lokal" nicht zur Verfuegung: Ohne Anmeldung gibt es keine Clerk-Nutzer.'
      )
  }
}
