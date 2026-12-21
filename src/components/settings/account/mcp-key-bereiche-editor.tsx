"use client"

/**
 * @fileoverview Bereiche eines bestehenden MCP-Schluessels anzeigen und aendern (BR3).
 *
 * @description
 * Zeigt Zuschnitt oder gewaehlte Bereiche eines vollen Schluessels. „Bereiche
 * aendern“ oeffnet dieselbe Auswahl wie beim Anlegen; Speichern schickt
 * `PATCH /api/account/mcp-key/[keyId]`. Der Schluessel bleibt derselbe —
 * die Verbindung in Claude muss nicht neu eingerichtet werden; Claude zeigt
 * die neue Werkzeugliste nach dem naechsten Neuladen der Verbindung.
 */

import { useState } from "react"
import { Button } from '@ks/ui'
import { zuschnittFuer, type BereichId } from "@/lib/mcp/werkzeug-bereiche"
import { McpBereicheAuswahl } from "./mcp-bereiche-auswahl"
import { readApiError, type BereichsKatalog, type McpBlockProps, type McpKeyInfo } from "./mcp-key-types"

interface McpKeyBereicheEditorProps extends McpBlockProps {
  schluessel: McpKeyInfo
  katalog: BereichsKatalog
}

/** Kurztext der Bereiche: Zuschnitt oder Liste der Titel. */
function zusammenfassung(schluessel: McpKeyInfo, katalog: BereichsKatalog): string {
  if (!schluessel.bereicheGesetzt) return "Alles (vor den Aufgabenbereichen erzeugt)"
  const z = zuschnittFuer(schluessel.bereiche)
  if (z !== null) {
    const titel = katalog.zuschnitte.find((x) => x.id === z)?.titel
    if (titel) return titel
  }
  return katalog.bereiche.filter((b) => schluessel.bereiche.includes(b.id)).map((b) => b.titel).join(", ")
}

export function McpKeyBereicheEditor({ schluessel, katalog, disabled, onWorkingChange, onError, onChanged }: McpKeyBereicheEditorProps) {
  const [entwurf, setEntwurf] = useState<BereichId[] | null>(null)

  const speichern = async () => {
    if (entwurf === null) return
    onWorkingChange(true)
    onError(null)
    try {
      const response = await fetch(`/api/account/mcp-key/${schluessel.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bereiche: entwurf }),
      })
      if (!response.ok) throw new Error(await readApiError(response, "Ändern der Bereiche fehlgeschlagen"))
      setEntwurf(null)
      await onChanged()
    } catch (aenderFehler) {
      onError(aenderFehler instanceof Error ? aenderFehler.message : String(aenderFehler))
    } finally {
      onWorkingChange(false)
    }
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        Bereiche: {zusammenfassung(schluessel, katalog)}
        {entwurf === null && (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto px-2 py-0 text-xs"
            onClick={() => setEntwurf([...schluessel.bereiche])}
            disabled={disabled}
          >
            Bereiche ändern
          </Button>
        )}
      </p>
      {entwurf !== null && (
        <div className="rounded-md border p-3 space-y-3">
          <McpBereicheAuswahl katalog={katalog} value={entwurf} onChange={setEntwurf} disabled={disabled} />
          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={speichern} disabled={disabled}>Speichern</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setEntwurf(null)} disabled={disabled}>
              Abbrechen
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Der Schlüssel bleibt derselbe. In Claude die Verbindung einmal neu laden (Konnektor bzw. Erweiterung
            aus- und einschalten), damit die neue Werkzeugliste erscheint.
          </p>
        </div>
      )}
    </div>
  )
}
