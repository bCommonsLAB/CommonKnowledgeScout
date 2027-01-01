/**
 * @fileoverview Einen neuen MCP-Schluessel anlegen: je Weg ein Aufruf, ein Ergebnis.
 *
 * Der Klartext-Schluessel existiert nur in diesem Ergebnis (gespeichert ist
 * der Hash); der Dialog zeigt es genau einmal.
 */

import type { BereichId } from "@/lib/mcp/werkzeug-bereiche"
import { readApiError } from "./mcp-key-types"

export type McpWeg = "konnektor" | "plugin" | "belege"

export type McpErgebnis =
  | { weg: "konnektor"; serverUrl: string; headerName: string; headerValue: string }
  | { weg: "plugin"; datei: Blob }
  | { weg: "belege"; belegUrl: string; host: string; pfad: string; schluessel: string }

async function post(url: string, body: Record<string, unknown>): Promise<Response> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(await readApiError(response, "Erzeugen fehlgeschlagen"))
  return response
}

/** Pflichtfeld der Antwort; fehlt es, ist das ein Fehler und kein leerer Wert. */
function text(body: unknown, feld: string): string {
  const wert = typeof body === "object" && body !== null ? (body as Record<string, unknown>)[feld] : undefined
  if (typeof wert !== "string") throw new Error(`Unerwartete Antwort des Servers — ${feld} fehlt`)
  return wert
}

export async function legeSchluesselAn(weg: McpWeg, label: string, bereiche: BereichId[]): Promise<McpErgebnis> {
  switch (weg) {
    case "konnektor": {
      const body: unknown = await (await post("/api/account/mcp-key", { label, umfang: "voll", bereiche })).json()
      return { weg, serverUrl: text(body, "serverUrl"), headerName: text(body, "headerName"), headerValue: text(body, "headerValue") }
    }
    case "plugin":
      return { weg, datei: await (await post("/api/account/mcp-plugin", { label, bereiche })).blob() }
    case "belege": {
      const body: unknown = await (await post("/api/account/mcp-key", { label, umfang: "belege" })).json()
      const belegUrl = text(body, "belegUrl")
      const url = new URL(belegUrl)
      return { weg, belegUrl, host: url.host, pfad: url.pathname, schluessel: text(body, "schluessel") }
    }
    default: {
      const unbekannt: never = weg
      throw new Error(`Unbekannter Weg: ${String(unbekannt)}`)
    }
  }
}

/** Startet den Download des Plugin-Archivs im Browser. */
export function speicherePlugin(datei: Blob): void {
  const url = URL.createObjectURL(datei)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = "knowledgescout-plugin.zip"
  anchor.click()
  URL.revokeObjectURL(url)
}
