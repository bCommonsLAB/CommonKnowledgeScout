/**
 * @fileoverview Gemeinsame Typen der Konto-Seite „Claude-Zugang (MCP)".
 */

import type { McpKeyUmfang } from '@/lib/mcp/key-umfang'

/** Ein Schluessel in der Liste — ohne Schluessel-Material. */
export interface McpKeyInfo {
  id: string
  /** `null` = Eintrag aus der Zeit vor den benannten Schluesseln. */
  label: string | null
  /** `belege` = darf nur Sitzungsbelege ablegen (Cloud-Sitzungen), nicht die Bruecke nutzen. */
  umfang: McpKeyUmfang
  createdAt: string
}

/** Was jeder Block der Seite vom Rahmen bekommt. */
export interface McpBlockProps {
  disabled: boolean
  onWorkingChange: (working: boolean) => void
  onError: (message: string | null) => void
  /** Nach einer Aenderung die Schluesselliste neu laden. */
  onChanged: () => Promise<void>
}

/** Fehlertext aus einer Fehlantwort der Account-API. */
export async function readApiError(response: Response, fallback: string): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null
  return typeof body?.error === "string" ? body.error : `${fallback} (HTTP ${response.status})`
}
