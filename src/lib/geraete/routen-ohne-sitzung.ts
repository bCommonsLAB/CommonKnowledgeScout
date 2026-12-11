/**
 * @fileoverview Geraete-Routen, die ohne Clerk-Sitzung erreichbar sind (Welle O4).
 *
 * Laeuft in der Middleware (Edge): keine Node-Importe. Jede dieser Routen
 * prueft selbst; ausserhalb der Liste bleibt alles unter `/api/geraete`
 * hinter der Anmeldung (Anfrage, Liste, Widerruf).
 */
const OHNE_SITZUNG: ReadonlyArray<{ methode: string; pfad: string }> = [
  { methode: 'GET', pfad: '/api/geraete/info' },
  { methode: 'POST', pfad: '/api/geraete/einloesen' },
  { methode: 'POST', pfad: '/api/geraete/fern' },
  // Welle H6 (E22): Abholen und Antworten der Bruecke ueber das Geraet.
  { methode: 'POST', pfad: '/api/geraete/bruecke/abholen' },
  { methode: 'POST', pfad: '/api/geraete/bruecke/antwort' },
]

export function isGeraeteRouteOhneSitzung(methode: string, pfad: string): boolean {
  return OHNE_SITZUNG.some((r) => r.methode === methode && r.pfad === pfad)
}
