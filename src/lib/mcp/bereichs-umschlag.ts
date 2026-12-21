/**
 * @fileoverview Bereichs-Umschlag der MCP-Bruecke (Vorhaben 5, Welle BR2).
 *
 * Wie die Geraete-Weiche (`geraete-weiche.ts`) ein Umschlag um
 * `server.registerTool`, EINE Stelle statt in jedem Werkzeug: Werkzeuge,
 * deren Bereich (`WERKZEUG_RECHTE`, Spalte `bereich`) nicht zur Auswahl des
 * Schluessels gehoert, werden gar nicht registriert. Der Agent sieht sie
 * nicht und kann sie nicht aufrufen; kein Werkzeugcode aendert sich.
 *
 * Der Umschlag ENGT nur ein. Die Stufe je Library prueft weiter die Weiche
 * bei jedem Aufruf (BR1): Ein Schluessel darf nie mehr als die Person.
 *
 * „Archivpflege“ gilt nur, wenn die Person eine Library mit Archivpflege
 * hat (`archivpflege.ts`); sonst bleibt der Bereich aus und `bruecke_info`
 * sagt, warum.
 */
import type { McpServer, RegisteredTool } from '@modelcontextprotocol/sdk/server/mcp.js'
import { BEREICH_IDS, type BereichId } from './werkzeug-bereiche'
import { WERKZEUG_RECHTE } from './werkzeug-rechte'

type Registrieren = (name: string, konfig: unknown, cb: unknown) => RegisteredTool

/**
 * Die Bereiche, deren Werkzeuge registriert werden: die des Schluessels, ohne
 * Archivpflege, wenn die Person keine Archiv-Library hat. Feste Reihenfolge.
 */
export function wirksameBereiche(amSchluessel: readonly BereichId[], hatArchivLibrary: boolean): BereichId[] {
  const gewaehlt = new Set(amSchluessel)
  return BEREICH_IDS.filter((b) => gewaehlt.has(b) && (b !== 'archivpflege' || hatArchivLibrary))
}

/** Schluessel fuer den Handler-Cache der Route (je Tuer UND Auswahl). */
export function bereichsSchluessel(aktiv: readonly BereichId[]): string {
  return BEREICH_IDS.filter((b) => aktiv.includes(b)).join('+')
}

/**
 * Legt den Umschlag um `registerTool`; gibt denselben Server zurueck. Ein
 * Werkzeug ohne Eintrag in `WERKZEUG_RECHTE` reicht er durch — dort wirft die
 * Weiche laut (Riegel BR1), statt dass es hier still verschwindet.
 */
export function mitBereichen(server: McpServer, aktiv: readonly BereichId[]): McpServer {
  const erlaubt = new Set(aktiv)
  const original = server.registerTool.bind(server) as unknown as Registrieren
  const ersetzt: Registrieren = (name, konfig, cb) => {
    const eintrag = WERKZEUG_RECHTE.get(name)
    if (eintrag === undefined || erlaubt.has(eintrag.bereich)) return original(name, konfig, cb)
    // Nicht registriert. Den Rueckgabewert nutzt keine Werkzeug-Datei (tools.ts).
    return NICHT_REGISTRIERT
  }
  ;(server as unknown as { registerTool: Registrieren }).registerTool = ersetzt
  return server
}

const nichtDa = (): never => {
  throw new Error('Werkzeug liegt ausserhalb der Bereiche dieses Schlüssels und ist nicht registriert.')
}

/** Platzhalter fuer ein nicht registriertes Werkzeug; jede Nutzung wirft laut. */
const NICHT_REGISTRIERT = {
  enabled: false,
  enable: nichtDa,
  disable: nichtDa,
  update: nichtDa,
  remove: nichtDa,
} as unknown as RegisteredTool
