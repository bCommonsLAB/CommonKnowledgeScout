/**
 * @fileoverview Middleware-Helfer der Anmelde-Schicht (Welle O1)
 *
 * `clerkMiddleware(handler)` mit derselben Form wie bei Clerk, damit
 * `src/middleware.ts` nur den Importpfad tauscht:
 * - Modus `clerk`: Clerks Middleware laeuft wie bisher; der Handler bekommt
 *   `auth()` und `auth.protect()` von Clerk.
 * - Modus `lokal`: OHNE Clerk-Middleware. Der Handler bekommt den lokalen
 *   Besitzer; `auth.protect()` laesst jede Anfrage durch, denn wer die App
 *   oeffnet, ist ihr Besitzer. Die oeffentlichen Ausnahmen im Handler
 *   (`isChatApiPath` usw.) bleiben unveraendert.
 *
 * Der Modus wird je Anfrage gelesen; fehlt `KS_AUTH_MODE`, scheitert jede
 * Anfrage laut (siehe `./mode`). Laeuft in der Edge-Laufzeit.
 */

import { clerkMiddleware as clerkNextMiddleware, createRouteMatcher } from '@clerk/nextjs/server'
import type { ClerkMiddlewareAuth } from '@clerk/nextjs/server'
import type { NextFetchEvent, NextMiddleware, NextRequest } from 'next/server'
import { getAuthMode } from './mode'
import { LOCAL_OWNER_AUTH } from './local-owner'
import type { AuthState } from './types'

export { createRouteMatcher }

/** Was der Middleware-Handler ueber die Anmeldung erfahren und verlangen kann */
export interface MiddlewareAuth {
  (): Promise<AuthState>
  /** Wirft (bzw. leitet zur Anmeldung um), wenn niemand angemeldet ist. */
  protect: () => Promise<unknown>
}

export type MiddlewareHandler = (
  auth: MiddlewareAuth,
  request: NextRequest,
  event: NextFetchEvent
) => ReturnType<NextMiddleware>

const localMiddlewareAuth: MiddlewareAuth = Object.assign(async () => LOCAL_OWNER_AUTH, {
  protect: async () => LOCAL_OWNER_AUTH,
})

export function clerkMiddleware(handler: MiddlewareHandler): NextMiddleware {
  // Clerks Middleware erst beim ersten Bedarf anlegen: im Modus `lokal` nie.
  let clerkHandler: NextMiddleware | null = null

  return (request, event) => {
    const mode = getAuthMode()
    switch (mode) {
      case 'clerk': {
        if (clerkHandler === null) {
          clerkHandler = clerkNextMiddleware((clerkAuth: ClerkMiddlewareAuth, req, evt) =>
            handler(clerkAuth, req, evt)
          )
        }
        return clerkHandler(request, event)
      }
      case 'lokal':
        return handler(localMiddlewareAuth, request, event)
    }
  }
}
