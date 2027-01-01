/**
 * @fileoverview Request-Kontext der MCP-Bruecke: der handelnde User.
 *
 * @description
 * Mit Account-Keys (Stufe 2) handelt jeder Request als der User seines Keys —
 * die Werkzeuge sind aber EINMAL registriert (createMcpHandler, Modul-Scope)
 * und koennen den User nicht als Parameter bekommen. AsyncLocalStorage
 * traegt ihn vom Auth-Check der Route bis in die Werkzeug-Aufrufe.
 *
 * Kein stiller Fallback: Ausserhalb eines Request-Kontexts wirft
 * `currentMcpUserEmail` — die Route setzt den Kontext IMMER (auch fuer den
 * Legacy-Env-Key, dort mit `MCP_USER_EMAIL`). BR2: dazu die Bereiche des
 * Schluessels, die `bruecke_info` meldet.
 *
 * @module mcp
 */

import { AsyncLocalStorage } from 'node:async_hooks'
import type { BereichId } from './werkzeug-bereiche'

/** Bereiche der Anfrage (BR2): was der Schluessel hat und was davon registriert ist. */
export interface McpBereichsKontext {
  amSchluessel: BereichId[]
  aktiv: BereichId[]
}

interface McpKontext { userEmail: string; tuer?: string; bereiche?: McpBereichsKontext; keyHash?: string }

const storage = new AsyncLocalStorage<McpKontext>()

/**
 * Fuehrt `fn` mit dem handelnden User aus (Route, nach erfolgreicher Auth).
 * `tuer` ist der Host, ueber den die Anfrage kam (`tuer.ts`); die Web-Route
 * setzt ihn immer, der In-Memory-Server auf dem Geraet hat keine Tuer.
 * `keyHash` fehlt beim Legacy-Env-Key und auf dem Geraet.
 */
export function runWithMcpUser<T>(userEmail: string, fn: () => T, tuer?: string, bereiche?: McpBereichsKontext, keyHash?: string): T {
  const email = userEmail.trim()
  if (email === '') throw new Error('MCP-Kontext: userEmail ist leer')
  if (tuer !== undefined && tuer.trim() === '') throw new Error('MCP-Kontext: tuer ist leer')
  return storage.run({
    userEmail: email,
    ...(tuer === undefined ? {} : { tuer: tuer.trim() }),
    ...(bereiche === undefined ? {} : { bereiche }),
    ...(keyHash === undefined ? {} : { keyHash }),
  }, fn)
}

/** Bereiche des laufenden Requests; `null` ohne Web-Route (Geraet, Tests): dort gilt keine Auswahl. */
export function currentMcpBereiche(): McpBereichsKontext | null {
  return storage.getStore()?.bereiche ?? null
}

/** Hash des Account-Keys dieser Anfrage; `null` beim Legacy-Env-Key und ohne Web-Route. */
export function currentMcpKeyHash(): string | null {
  return storage.getStore()?.keyHash ?? null
}

/** Tuer des laufenden Requests; `null` nur ohne Web-Route (Geraet, Tests ohne Tuer). */
export function currentMcpTuer(): string | null {
  return storage.getStore()?.tuer ?? null
}

/** Der User des laufenden MCP-Requests; wirft ausserhalb des Kontexts. */
export function currentMcpUserEmail(): string {
  const context = storage.getStore()
  if (!context) {
    throw new Error('MCP-Kontext fehlt — Werkzeug ausserhalb eines authentifizierten Requests aufgerufen')
  }
  return context.userEmail
}
