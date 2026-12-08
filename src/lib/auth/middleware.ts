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
 * Ohne die Faehigkeit `multipleUsers` weist die Middleware Pfade ab, die
 * mehrere Nutzer voraussetzen (`./mehrere-nutzer-pfade`, Welle O3).
 *
 * Der Modus wird je Anfrage gelesen; fehlt `KS_AUTH_MODE`, scheitert jede
 * Anfrage laut (siehe `./mode`). Laeuft in der Edge-Laufzeit.
 */

import { clerkMiddleware as clerkNextMiddleware } from '@clerk/nextjs/server'
import type { ClerkMiddlewareAuth } from '@clerk/nextjs/server'
import { NextResponse, type NextFetchEvent, type NextMiddleware, type NextRequest } from 'next/server'
import { authCapabilities } from './capabilities'
import { brauchtMehrereNutzer, NUR_MIT_MEHREREN_NUTZERN } from './mehrere-nutzer-pfade'
import { getAuthMode } from './mode'
import { LOCAL_OWNER_AUTH } from './local-owner'
import type { AuthState } from './types'

// Eigener Pfad-Abgleich statt Clerks (Welle L7): Die Muster werden beim Laden
// der Middleware angelegt, auch im Modus `lokal`, in dem Clerk fehlen darf.
export { createRouteMatcher } from './route-matcher'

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
    // Welle O3: Ohne mehrere Nutzer sind Mitglieder, Einladungen, Mails,
    // oeffentlicher Auftritt und MCP-Schluessel auch ueber alte Links nicht erreichbar.
    if (!authCapabilities(mode).multipleUsers && brauchtMehrereNutzer(request.nextUrl.pathname)) {
      return nichtVerfuegbar(request)
    }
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

/** 404 mit Klartext: API als JSON, Seiten als Text. */
function nichtVerfuegbar(request: NextRequest): NextResponse {
  if (request.nextUrl.pathname.startsWith('/api/')) {
    return NextResponse.json({ error: NUR_MIT_MEHREREN_NUTZERN }, { status: 404 })
  }
  return new NextResponse(NUR_MIT_MEHREREN_NUTZERN, {
    status: 404,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  })
}
