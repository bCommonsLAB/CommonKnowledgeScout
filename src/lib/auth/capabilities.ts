/**
 * @fileoverview Faehigkeiten des Anmelde-Modus (Welle O1)
 *
 * Die UI fragt Faehigkeiten ab, nicht den Modus und nicht „laeuft das in
 * Electron?". Welle O3 blendet damit im Modus `lokal` aus, was mehrere Nutzer
 * voraussetzt: Mitglieder und Einladungen, Mails, oeffentliches Publizieren
 * und Website, MCP-Kontoschluessel.
 *
 * Seit O4 auch je Library (`faehigkeitenDerLibrary`) und ob die Instanz sich
 * mit einer Web-Instanz verbinden kann (`webInstanzVerbinden`).
 * Client: `useAuthCapabilities()` aus `./client`.
 */

import { libraryHatMehrereNutzer, type Datenort } from '@/lib/db/datenort'
import { getAuthMode, type AuthMode } from './mode'

export interface AuthCapabilities {
  /** Es gibt mehrere Nutzer mit Anmeldung (Mitglieder, Einladungen, Mails an andere). */
  multipleUsers: boolean
  /**
   * Diese Instanz kann sich zusaetzlich mit einer Web-Instanz verbinden (Welle
   * O4): eine Instanz ohne Anmeldung, also die Desktop-App. Eine Web-Instanz
   * ist selbst das Gegenueber und verbindet sich nicht.
   */
  webInstanzVerbinden: boolean
}

const CLERK_CAPABILITIES: Readonly<AuthCapabilities> = Object.freeze({ multipleUsers: true, webInstanzVerbinden: false })
const LOKAL_CAPABILITIES: Readonly<AuthCapabilities> = Object.freeze({ multipleUsers: false, webInstanzVerbinden: true })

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

/**
 * Faehigkeiten fuer EINE Library (Welle O4): Eine Library an einer verbundenen
 * Web-Instanz hat Mitglieder, auch wenn die App selbst lokal arbeitet. Die
 * Unterscheidung trifft `src/lib/db/datenort.ts`, nicht diese Datei.
 */
export function faehigkeitenDerLibrary(mode: AuthMode, ort: Datenort): Readonly<AuthCapabilities> {
  const instanz = authCapabilities(mode)
  return { ...instanz, multipleUsers: libraryHatMehrereNutzer(ort, instanz.multipleUsers) }
}
