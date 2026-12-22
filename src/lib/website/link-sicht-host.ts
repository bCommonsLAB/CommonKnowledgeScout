/**
 * Link-Sicht nur auf der Hauptplattform (BR8, Owner-Entscheid 22.12.2026,
 * Punkt 8: keine eigene Domain fuer einen Wir-Raum, vorerst).
 *
 * Eine per `PUBLIC_DOMAIN_LIBRARY_MAP` gemappte Domain darf `/explore/<ihr-slug>`
 * ausliefern (Middleware, `resolveForeignExploreRedirect`), und die Lese-Routen
 * kennen den Host nicht. Ohne diesen Riegel zeigte eine Domain, die auf einen
 * Wir-Raum gemappt ist, dessen Seiten unter eigenem Namen. Die Startseite `/`
 * der Domain ist schon zu (`root-landing.ts` verlangt `isPublic`).
 *
 * Gesperrt wird jede gemappte Domain, nicht nur die des Wir-Raums: Die
 * Link-Sicht gehoert zur Hauptplattform. Laut geloggt, nicht still.
 */

import { getSiteRegistry, resolveSiteConfigForHost } from '@ks/shell'

export const LINK_SICHT_NICHT_AUF_DOMAIN =
  'Die Website eines Wir-Raums ist nur über die Hauptplattform erreichbar, nicht unter einer eigenen Domain'

/** Ist die Link-Sicht auf diesem Host erlaubt? Nur auf der Default-Site (Hauptplattform). */
export function linkSichtAufHostErlaubt(host: string | null | undefined): boolean {
  const registry = getSiteRegistry()
  return resolveSiteConfigForHost(host, registry) === registry.defaultSite
}

/** Wie oben, mit lauter Meldung bei Ablehnung. `wo` nennt die Route im Log. */
export function pruefeLinkSichtHost(host: string | null | undefined, wo: string, libraryId: string): boolean {
  if (linkSichtAufHostErlaubt(host)) return true
  console.error(`[link-sicht] ${wo}: Link-Sicht von Library "${libraryId}" auf Domain "${host}" abgelehnt. ${LINK_SICHT_NICHT_AUF_DOMAIN}.`)
  return false
}
