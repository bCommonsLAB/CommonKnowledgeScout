/**
 * @fileoverview Gemeinsamer Fehler der Clerk-Ersatzmodule (Welle L7)
 *
 * Baut man mit `KS_AUTH_MODE=lokal` (Desktop-Installer), ersetzt
 * `next.config.js` die Pakete `@clerk/nextjs` und `@clerk/nextjs/server`
 * durch die Module in diesem Ordner: Die Anmelde-Bibliothek liegt dann weder
 * im Browser- noch im Server-Buendel. Im Modus `lokal` ruft die
 * Anmelde-Schicht Clerk nie auf. Ruft es doch jemand auf, ist das ein Fehler
 * im Aufbau und scheitert laut, statt still „niemand angemeldet" zu liefern.
 */

export const OHNE_CLERK_GEBAUT =
  'Diese Fassung ist ohne Anmeldung gebaut (KS_AUTH_MODE=lokal beim Build): Clerk ist nicht enthalten.'

/** Liefert eine Funktion, die beim Aufruf mit Namen und Grund scheitert. */
export function fehlt(name: string): (...args: unknown[]) => never {
  return () => {
    throw new Error(`${name}() aufgerufen. ${OHNE_CLERK_GEBAUT} Wer Clerk braucht, baut mit KS_AUTH_MODE=clerk.`)
  }
}
