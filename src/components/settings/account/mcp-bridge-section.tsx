"use client"

/**
 * @fileoverview Account-Einstellungen: MCP-Zugang fuer Claude (Stufe 2).
 *
 * @description
 * Account-Domaene (nicht Library): Schluessel gelten fuer das ganze Konto —
 * alle Bibliotheken des Users. Je Verbindung ein eigener, benannter
 * Schluessel, einzeln widerrufbar (`mcp-key-list.tsx`). Die Seite zeigt nur
 * die Liste; Weg, Name und Rechte eines neuen Schluessels waehlt die Person
 * im Dialog (`mcp-neue-verbindung-dialog.tsx`), der ihn danach einmal zeigt.
 * Gespeichert ist nur der Hash. Bestehende Schluessel aendern ihre Bereiche
 * in der Liste (BR3).
 */

import { useCallback, useEffect, useState } from "react"
import { Button, Card, CardContent } from '@ks/ui'
import { McpKeyList } from "./mcp-key-list"
import { McpNeueVerbindungDialog } from "./mcp-neue-verbindung-dialog"
import { istBereichsKatalog, readApiError, type BereichsKatalog, type McpKeyInfo } from "./mcp-key-types"

function isKeyList(value: unknown): value is { keys: McpKeyInfo[] } {
  if (typeof value !== "object" || value === null) return false
  return Array.isArray((value as { keys?: unknown }).keys)
}

export function McpBridgeSection() {
  const [keys, setKeys] = useState<McpKeyInfo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isWorking, setIsWorking] = useState(false)
  const [katalog, setKatalog] = useState<BereichsKatalog | null>(null)
  const [dialogOffen, setDialogOffen] = useState(false)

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

  useEffect(() => {
    const ladeKatalog = async () => {
      try {
        const response = await fetch("/api/account/mcp-key/bereiche")
        if (!response.ok) throw new Error(await readApiError(response, "Abruf der Bereiche fehlgeschlagen"))
        const body: unknown = await response.json()
        if (!istBereichsKatalog(body)) throw new Error("Unerwartete Antwort des Servers — Bereiche fehlen")
        setKatalog(body)
      } catch (ladeFehler) {
        console.error("[MCP-Zugang] Bereiche nicht geladen", ladeFehler)
        setError(ladeFehler instanceof Error ? ladeFehler.message : String(ladeFehler))
      }
    }
    void ladeKatalog()
  }, [])

  const blockProps = {
    disabled: isWorking,
    onWorkingChange: setIsWorking,
    onError: setError,
    onChanged: loadKeys,
  }

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
              Claude-Zugang (MCP)
            </h3>
            <p className="text-sm text-muted-foreground mt-1">
              Verbindet Claude (Web, Mobil, Cowork, Desktop) mit deinen Bibliotheken. Jede Verbindung hat
              ihren eigenen Schlüssel und ihre eigenen Rechte.
            </p>
          </div>
          <Button className="shrink-0" onClick={() => setDialogOffen(true)} disabled={isWorking || katalog === null}>
            Neue Verbindung
          </Button>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <McpKeyList keys={keys} katalog={katalog} {...blockProps} />

        {dialogOffen && katalog && (
          <McpNeueVerbindungDialog katalog={katalog} onClose={() => setDialogOffen(false)} onChanged={loadKeys} />
        )}
      </CardContent>
    </Card>
  )
}
