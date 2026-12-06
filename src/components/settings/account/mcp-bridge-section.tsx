"use client"

/**
 * @fileoverview Account-Einstellungen: MCP-Zugang fuer Claude (Stufe 2).
 *
 * @description
 * Account-Domaene (nicht Library): Schluessel gelten fuer das ganze Konto —
 * alle Bibliotheken des Users. Je Verbindung ein eigener, benannter
 * Schluessel, einzeln widerrufbar (`mcp-key-list.tsx`). Zwei Wege, einen
 * anzulegen:
 * (a) Konnektor fuer Claude im Web und mobil — Adresse + Request-Header,
 *     einmalig angezeigt (`mcp-connector-block.tsx`);
 * (b) Desktop-Erweiterung (.mcpb) mit eingesetztem Schluessel
 *     (`mcp-extension-block.tsx`).
 * Gespeichert ist nur der Hash.
 */

import { useCallback, useEffect, useState } from "react"
import { Card, CardContent } from '@ks/ui'
import { McpBelegKeyBlock } from "./mcp-beleg-key-block"
import { McpConnectorBlock } from "./mcp-connector-block"
import { McpExtensionBlock } from "./mcp-extension-block"
import { McpKeyList } from "./mcp-key-list"
import { readApiError, type McpKeyInfo } from "./mcp-key-types"

function isKeyList(value: unknown): value is { keys: McpKeyInfo[] } {
  if (typeof value !== "object" || value === null) return false
  return Array.isArray((value as { keys?: unknown }).keys)
}

export function McpBridgeSection() {
  const [keys, setKeys] = useState<McpKeyInfo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isWorking, setIsWorking] = useState(false)

  const loadKeys = useCallback(async () => {
    try {
      const response = await fetch("/api/account/mcp-key")
      if (!response.ok) throw new Error(await readApiError(response, "Abruf der Schlüssel fehlgeschlagen"))
      const body: unknown = await response.json()
      if (!isKeyList(body)) throw new Error("Unerwartete Antwort des Servers — Schlüsselliste fehlt")
      setKeys(body.keys)
      setError(null)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError))
    }
  }, [])

  useEffect(() => {
    void loadKeys()
  }, [loadKeys])

  const blockProps = {
    disabled: isWorking,
    onWorkingChange: setIsWorking,
    onError: setError,
    onChanged: loadKeys,
  }

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div>
          <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            Claude-Zugang (MCP)
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            Verbindet Claude (Web, Mobil, Cowork, Desktop) mit deinen Bibliotheken. Ein
            Zugangsschlüssel gilt für dein ganzes Konto — alle Bibliotheken, die du hier siehst.
          </p>
        </div>

        <McpKeyList keys={keys} {...blockProps} />

        {error && <p className="text-sm text-destructive">{error}</p>}

        <McpConnectorBlock {...blockProps} />
        <McpExtensionBlock {...blockProps} />
        <McpBelegKeyBlock {...blockProps} />
      </CardContent>
    </Card>
  )
}
