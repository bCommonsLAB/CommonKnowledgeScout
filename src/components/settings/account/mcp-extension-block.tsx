"use client"

/**
 * @fileoverview Claude Desktop: Erweiterung (.mcpb) mit eigenem Schluessel herunterladen.
 *
 * @description
 * Jeder Download legt einen WEITEREN Schluessel an, der fertig eingetragen
 * im Bundle steckt. Fruehere Erweiterungen und Konnektoren bleiben gueltig.
 */

import { useState } from "react"
import { Button, Input } from '@ks/ui'
import { readApiError, type McpNeuerSchluesselProps } from "./mcp-key-types"

export function McpExtensionBlock({ disabled, onWorkingChange, onError, onChanged, bereiche }: McpNeuerSchluesselProps) {
  const [label, setLabel] = useState("Claude Desktop")

  const handleDownload = async () => {
    onWorkingChange(true)
    onError(null)
    try {
      const response = await fetch("/api/account/mcp-extension", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, bereiche }),
      })
      if (!response.ok) throw new Error(await readApiError(response, "Download fehlgeschlagen"))
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement("a")
      anchor.href = url
      anchor.download = "knowledgescout.mcpb"
      anchor.click()
      URL.revokeObjectURL(url)
      await onChanged()
    } catch (downloadError) {
      onError(downloadError instanceof Error ? downloadError.message : String(downloadError))
    } finally {
      onWorkingChange(false)
    }
  }

  return (
    <div className="rounded-lg border p-4 text-sm space-y-3">
      <p className="font-medium">Claude Desktop (Erweiterung)</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          maxLength={60}
          aria-label="Name der Verbindung"
          placeholder="Name der Verbindung, z. B. Büro-PC"
        />
        <Button variant="outline" onClick={handleDownload} disabled={disabled || bereiche === null || label.trim() === ""}>
          Erweiterung herunterladen (.mcpb)
        </Button>
      </div>
      <ol className="list-decimal pl-5 space-y-1 text-muted-foreground">
        <li>Datei herunterladen — sie heißt <code>knowledgescout.mcpb</code>.</li>
        <li>Claude-Desktop-App öffnen: Einstellungen → Erweiterungen.</li>
        <li>
          <strong>„Erweiterung installieren“</strong> wählen und die heruntergeladene Datei
          auswählen (oder die Datei ins Fenster ziehen).
        </li>
        <li>Fertig — Server-Adresse und Schlüssel sind schon eingetragen.</li>
      </ol>
      <p className="text-xs text-muted-foreground">
        Bei Verbindungsproblemen: Erweiterung einmal aus- und wieder einschalten; Diagnose im Log{" "}
        <code>%APPDATA%\Claude\logs\mcp-server-KnowledgeScout.log</code>.
      </p>
    </div>
  )
}
