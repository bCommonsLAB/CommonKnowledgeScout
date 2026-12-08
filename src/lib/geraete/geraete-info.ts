/**
 * @fileoverview Kennzeichen einer Web-Instanz, die Geraete verbindet (Welle O4).
 *
 * `GET /api/geraete/info` liefert es; die App prueft es, bevor sie das
 * Anmelde-Fenster oeffnet. Eine Zahl statt `true`, damit eine spaetere
 * Fassung der Schnittstelle erkennbar wird.
 */
export const GERAETE_INFO = { dienst: 'knowledgescout-web-instanz', geraeteVerbinden: 1 } as const

/** Ob eine Antwort das Kennzeichen dieser Fassung traegt. */
export function istGeraeteInfo(roh: unknown): boolean {
  if (roh === null || typeof roh !== 'object') return false
  const { dienst, geraeteVerbinden } = roh as { dienst?: unknown; geraeteVerbinden?: unknown }
  return dienst === GERAETE_INFO.dienst && geraeteVerbinden === GERAETE_INFO.geraeteVerbinden
}
