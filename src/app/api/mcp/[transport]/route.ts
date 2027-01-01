/**
 * @fileoverview MCP-Bruecke (Welle 5): KnowledgeScout als MCP-Server.
 *
 * @description
 * Streamable-HTTP-Endpunkt unter `/api/mcp/mcp` (mcp-handler, basePath
 * `/api/mcp`). Werkzeuge: `src/lib/mcp/tools.ts` — duenn ueber den
 * bestehenden Services (Coverage-Scan, Sync-Engine-Presets). Szenario und
 * Leitplanken: `docs/concepts/welle-5-mcp-testszenario.md`.
 *
 * Auth VOR dem Handler (Stufe 2): Legacy-Env-Key ODER signierter
 * Account-Key aus der Datenbank (`auth.ts`); der Request handelt als der
 * aufgeloeste User (AsyncLocalStorage, `request-context.ts`). Ohne
 * Konfiguration ist die Bruecke ZU (503), nicht offen. SSE-Transport ist bewusst nicht
 * konfiguriert (kein Redis) — moderne Clients nutzen Streamable HTTP;
 * stdio-Clients gehen ueber `mcp-remote`.
 *
 * Tuer (14.12.2026): Mehrere Domaenen koennen auf dieselbe Datenbank zeigen.
 * Je Tuer (Host der Anfrage, `tuer.ts`) gibt es einen eigenen Handler, damit
 * der Hinweis im initialize-Handshake die Tuer nennt; jede Antwort traegt sie
 * zusaetzlich im Feld `tuer` (Weiche).
 *
 * Bereiche (BR2, Vorhaben 5): Der Schluessel waehlt Aufgabenbereiche; der
 * Bereichs-Umschlag registriert nur deren Werkzeuge. Darum gibt es einen
 * Handler je Tuer UND wirksamer Bereichsauswahl (`bereichs-umschlag.ts`).
 *
 * @module api/mcp
 */

import { createMcpHandler } from 'mcp-handler'
import { checkMcpRequestAuthWithAccountKeys, mcpAuthFailureResponse } from '@/lib/mcp/auth'
import { bereichsKontext } from '@/lib/mcp/bereichs-auswahl'
import { bereichsSchluessel, mitBereichen } from '@/lib/mcp/bereichs-umschlag'
import { mitGeraeteWeiche } from '@/lib/mcp/geraete-weiche'
import { runWithMcpUser } from '@/lib/mcp/request-context'
import { registerKnowledgeScoutTools } from '@/lib/mcp/tools'
import { TOOLSET_VERSION } from '@/lib/mcp/tools-info'
import { tuerAusAnfrage, tuerHinweis } from '@/lib/mcp/tuer'
import type { BereichId } from '@/lib/mcp/werkzeug-bereiche'

/** Grosszuegig: Coverage-Scans und Engine-Laeufe koennen Minuten dauern. */
export const maxDuration = 600

type McpHandler = (request: Request) => Promise<Response>

/** Obergrenze fuer Tueren: echte Domaenen sind wenige, der Host-Kopf kommt vom Client. */
const MAX_TUEREN = 20
/** Je Tuer hoechstens 2^7 Bereichsauswahlen; die Obergrenze gilt den Tueren. */
const handlerJeTuer = new Map<string, Map<string, McpHandler>>()

function handlerFuer(tuer: string, aktiv: readonly BereichId[]): McpHandler | null {
  let jeAuswahl = handlerJeTuer.get(tuer)
  if (!jeAuswahl) {
    if (handlerJeTuer.size >= MAX_TUEREN) return null
    jeAuswahl = new Map()
    handlerJeTuer.set(tuer, jeAuswahl)
  }
  const auswahl = bereichsSchluessel(aktiv)
  const vorhanden = jeAuswahl.get(auswahl)
  if (vorhanden) return vorhanden
  const neu = createMcpHandler(
    (server) => {
      // Welle H6: Die Weiche leitet Aufrufe fuer Buero-Libraries an ein Geraet weiter.
      // BR2: Der Bereichs-Umschlag registriert nur Werkzeuge der gewaehlten Bereiche.
      registerKnowledgeScoutTools(mitBereichen(mitGeraeteWeiche(server), aktiv))
    },
    // A2: Version = Werkzeugsatz-Version — macht veraltete Client-Toollisten im Handshake sichtbar.
    { serverInfo: { name: 'knowledgescout', version: TOOLSET_VERSION }, instructions: tuerHinweis(tuer) },
    {
      basePath: '/api/mcp',
      maxDuration,
    },
  )
  jeAuswahl.set(auswahl, neu)
  return neu
}

async function authenticated(request: Request): Promise<Response> {
  // Nur volle Schluessel: ein Beleg-Schluessel (Cloud-Sitzung) darf die Werkzeuge nicht nutzen.
  const auth = await checkMcpRequestAuthWithAccountKeys(request, ['voll'])
  if (!auth.ok) return mcpAuthFailureResponse(auth.reason)
  const tuer = tuerAusAnfrage(request)
  const bereiche = await bereichsKontext(auth.userEmail, auth.bereiche)
  const handler = handlerFuer(tuer, bereiche.aktiv)
  if (!handler) {
    console.error('[MCP] Zu viele verschiedene Tueren (Host-Koepfe), Anfrage abgewiesen', { tuer, max: MAX_TUEREN })
    return Response.json({ error: `Unbekannte Tür ${tuer}: Diese Instanz bedient schon ${MAX_TUEREN} Domänen.` }, { status: 421 })
  }
  return runWithMcpUser(auth.userEmail, () => handler(request), tuer, bereiche, auth.keyHash)
}

export { authenticated as GET, authenticated as POST, authenticated as DELETE }
