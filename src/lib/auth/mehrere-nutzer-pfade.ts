/**
 * @fileoverview Pfade, die mehrere Nutzer voraussetzen (Welle O3)
 *
 * Ohne die Faehigkeit `multipleUsers` (Modus `lokal`, Desktop) gibt es keine
 * Mitglieder und Einladungen, keine Mails an andere, kein oeffentliches
 * Publizieren und keine Website, keine MCP-Kontoschluessel und keine
 * Zugaenge am Konto, keinen Wartekorb fuer Einreichungen anderer (Plan
 * `library-lebenszyklus` §11.0 und §11.2, „nein“).
 * Die Oberflaeche blendet sie aus; die Middleware weist ihre Pfade ab, damit
 * eine Nein-Domaene auch ueber einen alten Link nicht erreicht wird (§11.3).
 *
 * Laeuft in der Edge-Laufzeit (Middleware): keine Node-Importe.
 */

/** API-Pfade, die mehrere Nutzer oder den Server-Betrieb voraussetzen */
const API_MUSTER: readonly RegExp[] = [
  // Mitglieder, Einladungen, Zugriffsanfragen
  /^\/api\/libraries\/[^/]+\/(members|invites|access-requests?)(\/|$)/,
  /^\/api\/libraries\/invites\//,
  /^\/api\/member-invites\//,
  /^\/api\/user\/accept-pending-invites$/,
  // Oeffentlicher Auftritt, Website, Kontaktformular (Mail)
  /^\/api\/libraries\/[^/]+\/(public|website-image)(\/|$)/,
  /^\/api\/public\/libraries\/[^/]+\/contact$/,
  // MCP-Bruecke und Kontoschluessel, Zugaenge am Konto
  /^\/api\/mcp(\/|$)/,
  /^\/api\/account\/(mcp-key|mcp-extension|storage-connections|video-login)(\/|$)/,
  // Wartekorb: Einreichungen anderer zur Freigabe (ADR 0004)
  /^\/api\/submissions(\/|$)/,
  // Geraete verbinden (Welle O4): Die Desktop-App ist Geraet, nicht Web-Instanz.
  // Ihre eigene Verbindung laeuft ueber /api/verbindung.
  /^\/api\/geraete(\/|$)/,
]

/** Seiten, die mehrere Nutzer oder den Server-Betrieb voraussetzen */
const SEITEN_MUSTER: readonly RegExp[] = [
  /^\/settings\/public(\/|$)/,
  /^\/settings\/account(\/|$)/,
  /^\/(invite|einladung|sign-in|sign-up)(\/|$)/,
  /^\/library\/inbox(\/|$)/,
  /^\/geraet-verbinden(\/|$)/,
]

/** Ob ein Pfad nur mit mehreren Nutzern Sinn hat. */
export function brauchtMehrereNutzer(pathname: string): boolean {
  return API_MUSTER.some((m) => m.test(pathname)) || SEITEN_MUSTER.some((m) => m.test(pathname))
}

/** Text der Antwort, wenn ein solcher Pfad ohne mehrere Nutzer angefragt wird */
export const NUR_MIT_MEHREREN_NUTZERN =
  'Diese Funktion gibt es nur in der Web-Instanz mit Anmeldung. Die Desktop-App arbeitet lokal mit einer Person.'
