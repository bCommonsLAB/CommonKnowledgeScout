/**
 * @fileoverview Oeffentliche Adresse der MCP-Bruecke (Streamable HTTP).
 *
 * @description
 * EINE Stelle fuer die Adresse, die in der Desktop-Erweiterung steckt und die
 * ein Nutzer als „MCP-Server-URL" in einen Claude-Konnektor eintraegt. Basis
 * ist `NEXT_PUBLIC_APP_URL`; fehlt sie, wird geworfen statt eine Adresse zu
 * raten (`no-silent-fallbacks`).
 *
 * @module mcp
 */

/** Pfad des Streamable-HTTP-Endpunkts (mcp-handler, basePath `/api/mcp`). */
export const MCP_ENDPOINT_PATH = '/api/mcp/mcp'

/** Reine Variante — Basis wird injiziert (testbar). */
export function buildMcpServerUrl(appUrl: string | undefined): string {
  const base = appUrl?.trim() ?? ''
  if (base === '') {
    throw new Error('NEXT_PUBLIC_APP_URL nicht konfiguriert — Adresse der MCP-Bruecke unbekannt')
  }
  return `${base.replace(/\/+$/, '')}${MCP_ENDPOINT_PATH}`
}

/** Adresse aus der Prozess-Umgebung. */
export function requireMcpServerUrl(): string {
  return buildMcpServerUrl(process.env.NEXT_PUBLIC_APP_URL)
}

/** Upload-Adresse fuer Sitzungsbelege (Weg B, 06.12.2026) — fuer Beleg-Schluessel. */
export const BELEG_ENDPOINT_PATH = '/api/mcp/beleg'

/** Reine Variante; wirft wie die Bruecke ohne Basis. */
export function buildBelegUploadUrl(appUrl: string | undefined): string {
  return buildMcpServerUrl(appUrl).slice(0, -MCP_ENDPOINT_PATH.length) + BELEG_ENDPOINT_PATH
}

/** Adresse der Beleg-Ablage aus der Prozess-Umgebung. */
export function requireBelegUploadUrl(): string {
  return buildBelegUploadUrl(process.env.NEXT_PUBLIC_APP_URL)
}
