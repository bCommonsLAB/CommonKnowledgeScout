"use client"

/**
 * @fileoverview Liste der MCP-Schluessel eines Kontos, einzeln widerrufbar.
 *
 * @description
 * Je Verbindung (Konnektor, Desktop-Erweiterung, zweites Geraet) ein
 * Schluessel mit Namen. Widerrufen trifft nur diese eine Verbindung.
 */

import { Button } from '@ks/ui'
import { readApiError, type McpBlockProps, type McpKeyInfo } from "./mcp-key-types"

interface McpKeyListProps extends McpBlockProps {
  /** `null` = Liste wird noch geladen. */
  keys: McpKeyInfo[] | null
}

const UNNAMED = "Schlüssel ohne Namen (vor den benannten Schlüsseln erzeugt)"

export function McpKeyList({ keys, disabled, onWorkingChange, onError, onChanged }: McpKeyListProps) {
  const handleRevoke = async (key: McpKeyInfo) => {
    const name = key.label ?? UNNAMED
    if (!window.confirm(`„${name}“ widerrufen? Diese Verbindung verliert sofort den Zugang.`)) return
    onWorkingChange(true)
    onError(null)
    try {
      const response = await fetch(`/api/account/mcp-key/${key.id}`, { method: "DELETE" })
      if (!response.ok && response.status !== 404) {
        throw new Error(await readApiError(response, "Widerruf fehlgeschlagen"))
      }
      await onChanged()
    } catch (revokeError) {
      onError(revokeError instanceof Error ? revokeError.message : String(revokeError))
    } finally {
      onWorkingChange(false)
    }
  }

  return (
    <div className="rounded-lg border p-4 space-y-3">
      <p className="text-sm font-medium">Deine Zugangsschlüssel</p>
      {keys === null && <p className="text-sm text-muted-foreground">Wird geladen…</p>}
      {keys !== null && keys.length === 0 && (
        <p className="text-sm text-muted-foreground">Noch kein Zugangsschlüssel eingerichtet.</p>
      )}
      {keys !== null && keys.length > 0 && (
        <ul className="divide-y">
          {keys.map((key) => (
            <li key={key.id} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="text-sm break-words">
                  {key.label ?? UNNAMED}
                  {key.umfang === "belege" && (
                    <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">nur Belege</span>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  Erzeugt: {new Date(key.createdAt).toLocaleString("de-DE")}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => handleRevoke(key)} disabled={disabled}>
                Widerrufen
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        Jede Verbindung hat ihren eigenen Schlüssel. Ein neuer Schlüssel lässt die bestehenden
        gültig; widerrufen trifft nur die eine Verbindung. Der Schlüssel selbst wird nur beim
        Erzeugen einmal angezeigt.
      </p>
    </div>
  )
}
