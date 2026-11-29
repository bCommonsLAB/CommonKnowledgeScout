"use client"

/**
 * @fileoverview Claude-Konnektor (Web/Mobil): Adresse + Request-Header anzeigen.
 *
 * @description
 * Claude im Web und in der mobilen App bindet KnowledgeScout als
 * „benutzerdefinierten Konnektor" an: Name, MCP-Server-URL, danach ein fester
 * Request-Header. Dieser Block erzeugt dafuer den Konto-Schluessel und zeigt
 * ihn GENAU EINMAL — gespeichert ist nur der Hash. Erzeugen = Rotation: ein
 * frueherer Konnektor oder eine frueher installierte Erweiterung verliert
 * den Zugang.
 */

import { useState } from "react"
import { Button } from '@ks/ui'

interface ConnectorCredentials {
  serverUrl: string
  headerName: string
  headerValue: string
}

interface McpConnectorBlockProps {
  /** Es gibt bereits einen Schluessel — Erzeugen macht ihn ungueltig. */
  hasExistingKey: boolean
  disabled: boolean
  onWorkingChange: (working: boolean) => void
  onError: (message: string | null) => void
  onRotated: () => Promise<void>
}

function isCredentials(value: unknown): value is ConnectorCredentials {
  if (typeof value !== "object" || value === null) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.serverUrl === "string" &&
    typeof record.headerName === "string" &&
    typeof record.headerValue === "string"
  )
}

function CopyRow({ label, value, onError }: { label: string; value: string; onError: (m: string) => void }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      onError(`„${label}“ konnte nicht kopiert werden — bitte von Hand markieren und kopieren.`)
    }
  }
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex items-start gap-2">
        <code className="flex-1 rounded bg-muted px-2 py-1.5 text-xs break-all select-all">{value}</code>
        <Button variant="outline" size="sm" onClick={copy}>
          {copied ? "Kopiert" : "Kopieren"}
        </Button>
      </div>
    </div>
  )
}

export function McpConnectorBlock(props: McpConnectorBlockProps) {
  const { hasExistingKey, disabled, onWorkingChange, onError, onRotated } = props
  const [credentials, setCredentials] = useState<ConnectorCredentials | null>(null)

  const handleCreate = async () => {
    if (
      hasExistingKey &&
      !window.confirm(
        "Es gibt bereits einen Zugangsschlüssel. Ein neuer macht den alten ungültig — ein bestehender Konnektor oder eine installierte Erweiterung verliert den Zugang. Fortfahren?",
      )
    ) {
      return
    }
    onWorkingChange(true)
    onError(null)
    try {
      const response = await fetch("/api/account/mcp-key", { method: "POST" })
      const body: unknown = await response.json().catch(() => null)
      if (!response.ok) {
        const message = (body as { error?: string } | null)?.error
        throw new Error(message ?? `Erzeugen fehlgeschlagen (HTTP ${response.status})`)
      }
      if (!isCredentials(body)) throw new Error("Unerwartete Antwort des Servers — Zugangsdaten fehlen")
      setCredentials(body)
      await onRotated()
    } catch (createError) {
      onError(createError instanceof Error ? createError.message : String(createError))
    } finally {
      onWorkingChange(false)
    }
  }

  return (
    <div className="rounded-lg border p-4 text-sm space-y-3">
      <div>
        <p className="font-medium">Claude im Web und in der mobilen App (Konnektor)</p>
        <p className="text-xs text-muted-foreground mt-1">
          Einmal eingerichtet, gilt der Konnektor in deinem ganzen Claude-Konto — Web, Desktop und Mobil.
        </p>
      </div>

      <Button onClick={handleCreate} disabled={disabled}>
        Zugangsdaten für Konnektor erzeugen
      </Button>

      {credentials && (
        <div className="rounded-lg border border-amber-500/50 bg-amber-500/5 p-3 space-y-3">
          <p className="text-xs font-medium">
            Jetzt kopieren — der Schlüssel wird nur dieses eine Mal angezeigt.
          </p>
          <CopyRow label="Name" value="KnowledgeScout" onError={onError} />
          <CopyRow label="MCP-Server-URL" value={credentials.serverUrl} onError={onError} />
          <CopyRow label="Request-Header: Name" value={credentials.headerName} onError={onError} />
          <CopyRow label="Request-Header: Wert" value={credentials.headerValue} onError={onError} />
        </div>
      )}

      <ol className="list-decimal pl-5 space-y-1 text-muted-foreground">
        <li>Zugangsdaten erzeugen (Knopf oben).</li>
        <li>
          In Claude: Einstellungen → Konnektoren → <strong>„Benutzerdefinierten Konnektor hinzufügen“</strong>.
        </li>
        <li>Name und MCP-Server-URL eintragen, dann „Weiter“.</li>
        <li>
          Bei der Anmeldung <strong>„Keine Anmeldung“</strong> wählen — KnowledgeScout nutzt hier kein OAuth.
        </li>
        <li>
          Im Schritt <strong>„Request-Header“</strong> einen Header anlegen: Name und Wert von oben
          (der Wert beginnt mit <code>Bearer</code>, danach ein Leerzeichen und der Schlüssel).
        </li>
        <li>Speichern und den Konnektor im Gespräch über „+“ → Konnektoren einschalten.</li>
      </ol>
      <p className="text-xs text-muted-foreground">
        Der Schlüssel handelt mit deinen vollen Rechten in allen deinen Bibliotheken. Gib ihn nicht weiter;
        bei Verdacht: „Schlüssel widerrufen“.
      </p>
    </div>
  )
}
