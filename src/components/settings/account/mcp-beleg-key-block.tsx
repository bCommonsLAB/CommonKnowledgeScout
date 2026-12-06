"use client"

/**
 * @fileoverview Beleg-Schluessel fuer Cloud-Sitzungen erzeugen (Weg B).
 *
 * @description
 * Cloud-Sitzungen von Claude Code laufen auf einem fremden Rechner und
 * erreichen den Speicher des Owners nicht. Mit diesem Schluessel schicken sie ihren
 * Sitzungsbeleg an `/api/mcp/beleg`; der Server legt ihn ins Vorhaben und
 * schliesst die Sitzung ab. Der Schluessel darf NUR das — die Werkzeuge der
 * Bruecke lehnt er ab (Umfang `belege`). Angezeigt GENAU EINMAL, als zwei
 * Zeilen fuer die Umgebungsvariablen der Cloud-Umgebung.
 */

import { useState } from "react"
import { Button, Input } from '@ks/ui'
import { CopyRow } from "./mcp-copy-row"
import { readApiError, type McpBlockProps } from "./mcp-key-types"

interface BelegCredentials {
  belegUrl: string
  schluessel: string
}

function isBelegCredentials(value: unknown): value is BelegCredentials {
  if (typeof value !== "object" || value === null) return false
  const record = value as Record<string, unknown>
  return typeof record.belegUrl === "string" && typeof record.schluessel === "string"
}

function hostVon(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

export function McpBelegKeyBlock({ disabled, onWorkingChange, onError, onChanged }: McpBlockProps) {
  const [credentials, setCredentials] = useState<BelegCredentials | null>(null)
  const [label, setLabel] = useState("Cloud-Sitzungen (Belege)")

  const handleCreate = async () => {
    onWorkingChange(true)
    onError(null)
    try {
      const response = await fetch("/api/account/mcp-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, umfang: "belege" }),
      })
      if (!response.ok) throw new Error(await readApiError(response, "Erzeugen fehlgeschlagen"))
      const body: unknown = await response.json()
      if (!isBelegCredentials(body)) throw new Error("Unerwartete Antwort des Servers — Adresse oder Schlüssel fehlt")
      setCredentials(body)
      await onChanged()
    } catch (createError) {
      onError(createError instanceof Error ? createError.message : String(createError))
    } finally {
      onWorkingChange(false)
    }
  }

  return (
    <div className="rounded-lg border p-4 text-sm space-y-3">
      <div>
        <p className="font-medium">Belege aus Cloud-Sitzungen ablegen</p>
        <p className="text-xs text-muted-foreground mt-1">
          Für Claude Code im Web: Die Sitzung schickt ihren Beleg selbst ins Archiv, du musst ihn nicht
          mehr von Hand hineinziehen. Dieser Schlüssel darf nur Belege ablegen, sonst nichts.
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          maxLength={60}
          aria-label="Name der Verbindung"
          placeholder="Name der Verbindung, z. B. Cloud-Sitzungen"
        />
        <Button onClick={handleCreate} disabled={disabled || label.trim() === ""}>
          Beleg-Schlüssel erzeugen
        </Button>
      </div>

      {credentials && (
        <div className="rounded-lg border border-amber-500/50 bg-amber-500/5 p-3 space-y-3">
          <p className="text-xs font-medium">
            Jetzt kopieren — der Schlüssel wird nur dieses eine Mal angezeigt.
          </p>
          <CopyRow label="Umgebungsvariable 1" value={`KS_BELEG_URL=${credentials.belegUrl}`} onError={onError} />
          <CopyRow label="Umgebungsvariable 2" value={`KS_BELEG_KEY=${credentials.schluessel}`} onError={onError} />
          <CopyRow label="Erlaubte Domain (Netzwerkzugriff)" value={hostVon(credentials.belegUrl)} onError={onError} />
        </div>
      )}

      <ol className="list-decimal pl-5 space-y-1 text-muted-foreground">
        <li>Schlüssel erzeugen (Knopf oben).</li>
        <li>In Claude Code im Web die Umgebung bearbeiten, in der deine Sitzungen laufen.</li>
        <li>Unter <strong>Umgebungsvariablen</strong> die beiden Zeilen von oben einfügen.</li>
        <li>
          Unter <strong>Netzwerkzugriff</strong> die Domain von oben erlauben (sonst erreicht die
          Sitzung KnowledgeScout nicht).
        </li>
        <li>Ab der nächsten Sitzung legt „Sitzung abschließen“ den Beleg selbst ab.</li>
      </ol>
    </div>
  )
}
