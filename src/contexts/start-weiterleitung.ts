/**
 * @fileoverview Wann eine Person ohne eigene Library nach `/start` geleitet wird.
 *
 * Der Speicher-Kontext schickt Creators ohne eigene Library auf das Dashboard
 * `/start`, wo der Anlage-Assistent die erste Library anbietet. Auf `/start`
 * selbst darf das nicht passieren: Die Weiterleitung laedt die Seite neu, der
 * Merker „schon weitergeleitet" ist danach weg, und die Seite laedt sich alle
 * 500 ms neu (Befund Desktop-App, 07.12.2026: „Neue Bibliothek anlegen"
 * flackert). In den Einstellungen bleibt die Person ebenfalls.
 */

/** Ob der Speicher-Kontext von diesem Pfad aus nach `/start` weiterleiten soll. */
export function sollZumStartWeiterleiten(pfad: string): boolean {
  if (pfad === '/start' || pfad.startsWith('/start/')) return false
  if (pfad === '/settings' || pfad.startsWith('/settings/')) return false
  return true
}
