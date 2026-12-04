/**
 * @fileoverview Faehigkeiten des Anmelde-Modus (Welle O1)
 *
 * Die UI fragt Faehigkeiten ab, nicht den Modus und nicht „laeuft das in
 * Electron?". Welle O3 blendet damit im Modus `lokal` aus, was mehrere Nutzer
 * voraussetzt: Mitglieder und Einladungen, Mails, oeffentliches Publizieren
 * und Website, MCP-Kontoschluessel.
 *
 * In O1 wird die Faehigkeit nur angeboten; nichts in der UI liest sie schon.
 * Client: `useAuthCapabilities()` aus `./client`.
 */

import { getAuthMode, type AuthMode } from './mode'

export interface AuthCapabilities {
  /** Es gibt mehrere Nutzer mit Anmeldung (Mitglieder, Einladungen, Mails an andere). */
  multipleUsers: boolean
}

const CLERK_CAPABILITIES: Readonly<AuthCapabilities> = Object.freeze({ multipleUsers: true })
const LOKAL_CAPABILITIES: Readonly<AuthCapabilities> = Object.freeze({ multipleUsers: false })

/** Faehigkeiten fuer einen Modus; deckt jeden Modus ausdruecklich ab. */
export function authCapabilities(mode: AuthMode): Readonly<AuthCapabilities> {
  switch (mode) {
    case 'clerk':
      return CLERK_CAPABILITIES
    case 'lokal':
      return LOKAL_CAPABILITIES
  }
}

/** Faehigkeiten dieser Installation (Server). Wirft, wenn `KS_AUTH_MODE` fehlt. */
export function getAuthCapabilities(): Readonly<AuthCapabilities> {
  return authCapabilities(getAuthMode())
}
