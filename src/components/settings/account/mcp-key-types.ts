/**
 * @fileoverview Gemeinsame Typen der Konto-Seite „Claude-Zugang (MCP)".
 */

import type { McpKeyUmfang } from '@/lib/mcp/key-umfang'
import type { BereichsKatalog } from '@/lib/mcp/bereichs-katalog'
import type { BereichId } from '@/lib/mcp/werkzeug-bereiche'

export type { BereichsKatalog }

/** Ein Schluessel in der Liste — ohne Schluessel-Material. */
export interface McpKeyInfo {
  id: string
  /** `null` = Eintrag aus der Zeit vor den benannten Schluesseln. */
  label: string | null
  /** `belege` = darf nur Sitzungsbelege ablegen (Cloud-Sitzungen), nicht die Bruecke nutzen. */
  umfang: McpKeyUmfang
  /** Aufgabenbereiche (BR2/BR3); bei Beleg-Schluesseln leer. */
  bereiche: BereichId[]
  /** `false` = vor den Bereichen erzeugt, hat alle Bereiche. */
  bereicheGesetzt: boolean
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

/** Bloecke, die einen neuen vollen Schluessel anlegen: mit der gewaehlten Bereichsauswahl. */
export interface McpNeuerSchluesselProps extends McpBlockProps {
  /** `null` = Katalog noch nicht geladen oder gescheitert; dann kein Anlegen. */
  bereiche: BereichId[] | null
}

/** Grobe Formpruefung der Katalog-Antwort (`/api/account/mcp-key/bereiche`). */
export function istBereichsKatalog(value: unknown): value is BereichsKatalog {
  if (typeof value !== "object" || value === null) return false
  const record = value as Record<string, unknown>
  return Array.isArray(record.bereiche) && Array.isArray(record.zuschnitte) && typeof record.vorgabe === "string"
}

/** Fehlertext aus einer Fehlantwort der Account-API. */
export async function readApiError(response: Response, fallback: string): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null
  return typeof body?.error === "string" ? body.error : `${fallback} (HTTP ${response.status})`
}
