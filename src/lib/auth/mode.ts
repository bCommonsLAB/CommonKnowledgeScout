/**
 * @fileoverview Anmelde-Modus der Installation (Welle O1, ADR 0013)
 *
 * Der Modus kommt aus `KS_AUTH_MODE` und muss AUSDRUECKLICH gesetzt sein:
 * - `clerk`: Anmeldung ueber Clerk (Server, heutige Desktop-App)
 * - `lokal`: keine Anmeldung; wer die App oeffnet, ist ihr Besitzer
 *   (Desktop offline, wird erst in Welle O3 eingeschaltet)
 *
 * Fehlt der Wert oder ist er unbekannt, wirft `getAuthMode()` — kein stiller
 * Rueckfall auf `clerk` (docs/contracts/no-silent-fallbacks.md).
 *
 * Die Datei importiert nichts von Clerk und laeuft in Node, in der Edge
 * (Middleware) und in Tests.
 *
 * @see docs/plans/geplant/offline-desktop.plan.md (Abschnitt 6, O1)
 */

/** Name der Umgebungsvariable, die den Modus festlegt */
export const AUTH_MODE_ENV = 'KS_AUTH_MODE'

/** Erlaubte Anmelde-Modi */
export type AuthMode = 'clerk' | 'lokal'

const AUTH_MODES: ReadonlySet<string> = new Set<AuthMode>(['clerk', 'lokal'])

function isAuthMode(value: string): value is AuthMode {
  return AUTH_MODES.has(value)
}

/**
 * Prueft einen Rohwert und liefert den Modus. Wirft bei fehlendem oder
 * unbekanntem Wert, mit einem Hinweis, was zu setzen ist.
 */
export function parseAuthMode(raw: string | undefined): AuthMode {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (value === '') {
    throw new Error(
      `${AUTH_MODE_ENV} ist nicht gesetzt. Erlaubt sind "clerk" (Server, Anmeldung ueber Clerk) ` +
        `und "lokal" (Desktop ohne Anmeldung). Fuer den Server: ${AUTH_MODE_ENV}=clerk.`
    )
  }
  if (!isAuthMode(value)) {
    throw new Error(`${AUTH_MODE_ENV}="${value}" ist unbekannt. Erlaubt sind "clerk" und "lokal".`)
  }
  return value
}

/**
 * Modus dieser Installation, bei jedem Aufruf frisch aus der Umgebung gelesen.
 * Nur auf dem Server (Route-Handler, Server-Komponenten, Middleware) nutzen;
 * der Browser bekommt den Modus ueber `AuthProvider` (siehe `./provider`).
 */
export function getAuthMode(): AuthMode {
  // Bewusst als fester Ausdruck, nicht `process.env[AUTH_MODE_ENV]`:
  // In der Edge-Laufzeit der Middleware ist nur dieser Zugriff verlaesslich.
  // KS_AUTH_BUENDEL setzt next.config.js beim Build fest ein (Welle L7).
  return pruefeModusZumBuendel(parseAuthMode(process.env.KS_AUTH_MODE), process.env.KS_AUTH_BUENDEL)
}

/**
 * Passt der Modus zum Buendel? (Welle L7) Ein mit `KS_AUTH_MODE=lokal`
 * gebautes Buendel enthaelt Clerk nicht (`next.config.js`); startet es
 * trotzdem im Modus `clerk`, scheitert jede Anfrage hier mit Klartext statt
 * spaeter irgendwo im Ersatzmodul. Ohne Wert (Tests, Skripte, nicht von Next
 * gebaut) ist Clerk vorhanden.
 */
export function pruefeModusZumBuendel(mode: AuthMode, buendel: string | undefined): AuthMode {
  switch (buendel) {
    case undefined:
    case 'mit-clerk':
      return mode
    case 'ohne-clerk':
      if (mode === 'clerk') {
        throw new Error(
          `${AUTH_MODE_ENV}="clerk", aber diese Fassung ist ohne Anmeldung gebaut (Build mit ${AUTH_MODE_ENV}=lokal). ` +
            `Entweder ${AUTH_MODE_ENV}=lokal setzen oder mit ${AUTH_MODE_ENV}=clerk neu bauen.`
        )
      }
      return mode
    default:
      throw new Error(`KS_AUTH_BUENDEL="${buendel}" ist unbekannt. Erlaubt: "mit-clerk" oder "ohne-clerk" (setzt next.config.js).`)
  }
}
