/**
 * @fileoverview Einen Auftrag der Bruecke auf diesem Geraet ausfuehren (Welle H6, B4).
 *
 * Dieselben Werkzeuge wie an der Web-Instanz: `registerKnowledgeScoutTools`
 * auf einem `McpServer` im Speicher, verbunden ueber den In-Memory-Transport
 * des SDK. Es oeffnet sich keine Route; `/api/mcp` bleibt im Modus `lokal`
 * gesperrt.
 *
 * Als wer: als der lokale Besitzer (`LOCAL_OWNER_EMAIL`), wie jeder Zugriff
 * der App auf eine verbundene Library (`fern-lesen.ts`). Die Web-Instanz setzt
 * bei jedem Fern-Aufruf die Person des Geraete-Schluessels ein und prueft
 * deren Rechte; die Weiche hat vorher geprueft, dass diese Person die Person
 * des MCP-Kontoschluessels ist (E22).
 *
 * Nur Libraries, die diese App aus der Verbindung kennt, mit Speichertyp
 * `helfer` und gepruefem Ordner; sonst ein Fehler mit dem Klartext von
 * `helfer-ordner.ts`. Nur Werkzeuge auf `GERAETE_WERKZEUGE` dieser App.
 *
 * Aktions-Protokoll (H6b): Schreibende Werkzeuge protokollieren hier nicht
 * (`protokollBeiDerWebInstanz`); den Eintrag mit Begruendung und
 * `ausgefuehrtAuf` schreibt die Web-Instanz, die den Aufruf weitergeleitet hat.
 */
import 'server-only'
import type { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { LOCAL_OWNER_EMAIL } from '@/lib/auth/local-owner'
import type { AbgeholterAuftrag } from '@/lib/geraete/bruecke-auftrag'
import { istWerkzeugErgebnis, type WerkzeugErgebnis } from '@/lib/mcp/ausgefuehrt-auf'
import { GERAETE_WERKZEUGE } from '@/lib/mcp/geraete-werkzeuge'
import { protokollBeiDerWebInstanz } from '@/lib/mcp/protokoll'
import { runWithMcpUser } from '@/lib/mcp/request-context'
import { errorResult } from '@/lib/mcp/tool-shared'
import { gemerkteLibraries, stelleDatenortBereit } from './datenort-merken'
import { helferOrdnerFuerZugriff, istHelferLibrary } from './helfer-ordner'

let client: Promise<Client> | null = null

/** Server und Client im Speicher, einmal je Prozess. */
async function werkzeugClient(): Promise<Client> {
  if (!client) {
    client = (async () => {
      const [{ McpServer }, { Client: McpClient }, { InMemoryTransport }, { registerKnowledgeScoutTools }, { TOOLSET_VERSION }] = await Promise.all([
        import('@modelcontextprotocol/sdk/server/mcp.js'),
        import('@modelcontextprotocol/sdk/client/index.js'),
        import('@modelcontextprotocol/sdk/inMemory.js'),
        import('@/lib/mcp/tools'),
        import('@/lib/mcp/tools-info'),
      ])
      const server = new McpServer({ name: 'knowledgescout-geraet', version: TOOLSET_VERSION })
      registerKnowledgeScoutTools(server)
      const [serverSeite, clientSeite] = InMemoryTransport.createLinkedPair()
      await server.connect(serverSeite)
      const neu = new McpClient({ name: 'bruecken-abholer', version: TOOLSET_VERSION })
      await neu.connect(clientSeite)
      return neu
    })()
    client.catch(() => { client = null })
  }
  return client
}

/** Prueft, ob dieses Geraet den Auftrag annehmen darf; wirft mit Klartext. */
async function pruefeAuftrag(auftrag: AbgeholterAuftrag): Promise<void> {
  if (!GERAETE_WERKZEUGE.has(auftrag.werkzeug)) {
    throw new Error(`Das Werkzeug ${auftrag.werkzeug} läuft nicht auf diesem Gerät (nicht auf der Liste der Geräte-Werkzeuge dieser App).`)
  }
  await stelleDatenortBereit()
  const library = (await gemerkteLibraries())?.libraries.find((l) => l.id === auftrag.libraryId)
  if (!library) throw new Error(`Diese App kennt die Library ${auftrag.libraryId} aus keiner Verbindung.`)
  if (!istHelferLibrary(library.steckbrief)) {
    throw new Error(`Die Library ${auftrag.libraryId} ist auf diesem Gerät nicht als Büro-Library geöffnet (Dateien bei den Helfern).`)
  }
  // Wirft mit dem Klartext von helfer-ordner.ts: kein Ordner, nicht geprueft, gesperrt.
  await helferOrdnerFuerZugriff(auftrag.libraryId)
}

/** Fuehrt den Auftrag aus; jeder Fehler wird ein Fehler-Ergebnis mit Klartext. */
export async function fuehreAuftragAus(auftrag: AbgeholterAuftrag): Promise<WerkzeugErgebnis> {
  try {
    await pruefeAuftrag(auftrag)
    const c = await werkzeugClient()
    // Als lokaler Besitzer; das Aktions-Protokoll schreibt die Web-Instanz (H6b).
    const ergebnis: unknown = await runWithMcpUser(LOCAL_OWNER_EMAIL, () =>
      protokollBeiDerWebInstanz(() => c.callTool({ name: auftrag.werkzeug, arguments: auftrag.argumente })),
    )
    if (!istWerkzeugErgebnis(ergebnis)) throw new Error(`Das Werkzeug ${auftrag.werkzeug} lieferte eine Antwort in unbekannter Form.`)
    return ergebnis
  } catch (error) {
    return errorResult(error)
  }
}

/** Nur fuer Tests: Server und Client neu aufbauen. */
export function werkzeugClientVergessen(): void {
  client = null
}
