"use client"

/**
 * @fileoverview Beleg-Schluessel fuer Cloud-Sitzungen erzeugen (Weg B).
 *
 * @description
 * Cloud-Sitzungen von Claude Code laufen auf einem fremden Rechner und
 * erreichen den Speicher des Owners nicht. Mit diesem Schluessel schicken sie ihren
 * Sitzungsbeleg an `/api/mcp/beleg`; der Server legt ihn ins Vorhaben und
 * schliesst die Sitzung ab. Der Schluessel darf NUR das — die Werkzeuge der
 * Bruecke lehnt er ab (Umfang `belege`).
 *
 * Angezeigt GENAU EINMAL, aufgeteilt auf die Felder, die Claude Code im Web
 * dafuer anbietet: ein Secret „Bearer" (erlaubte Website, Pfad-Praefix,
 * Schluessel als Wert — die Umgebung haengt ihn selbst an, die Sitzung sieht
 * ihn nie) und die Umgebungsvariable `KS_BELEG_URL` (nicht geheim).
 */

import { useState } from "react"
import { Button, Input } from '@ks/ui'
import { CopyRow } from "./mcp-copy-row"
import { readApiError, type McpBlockProps } from "./mcp-key-types"

interface BelegCredentials {
  belegUrl: string
  schluessel: string
}

interface BelegAnzeige extends BelegCredentials {
  host: string
  pfad: string
}

function isBelegCredentials(value: unknown): value is BelegCredentials {
  if (typeof value !== "object" || value === null) return false
  const record = value as Record<string, unknown>
  return typeof record.belegUrl === "string" && typeof record.schluessel === "string"
}

/** Zerlegt die Adresse fuer die Secret-Felder; eine kaputte Adresse ist ein Fehler, kein Ersatzwert. */
function zuAnzeige(credentials: BelegCredentials): BelegAnzeige {
  let url: URL
  try {
    url = new URL(credentials.belegUrl)
  } catch {
    throw new Error(`Der Server nennt keine gültige Beleg-Adresse („${credentials.belegUrl}“)`)
  }
  return { ...credentials, host: url.host, pfad: url.pathname }
}

export function McpBelegKeyBlock({ disabled, onWorkingChange, onError, onChanged }: McpBlockProps) {
  const [anzeige, setAnzeige] = useState<BelegAnzeige | null>(null)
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
      setAnzeige(zuAnzeige(body))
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

      {anzeige && (
        <div className="rounded-lg border border-amber-500/50 bg-amber-500/5 p-3 space-y-3">
          <p className="text-xs font-medium">
            Jetzt kopieren — der Schlüssel wird nur dieses eine Mal angezeigt.
          </p>
          <p className="text-xs text-muted-foreground">Ins Fenster „Secret hinzufügen“ (Secret-Typ Bearer):</p>
          <CopyRow label="Erlaubte Websites" value={anzeige.host} onError={onError} />
          <CopyRow label="Pfad-Präfixe" value={anzeige.pfad} onError={onError} />
          <CopyRow label="Wert (Header Authorization, Präfix Bearer)" value={anzeige.schluessel} onError={onError} />
          <p className="text-xs text-muted-foreground">Unter Umgebungsvariablen derselben Umgebung (nicht geheim):</p>
          <CopyRow label="Umgebungsvariable" value={`KS_BELEG_URL=${anzeige.belegUrl}`} onError={onError} />
        </div>
      )}

      <ol className="list-decimal pl-5 space-y-1 text-muted-foreground">
        <li>Schlüssel erzeugen (Knopf oben).</li>
        <li>
          In Claude: Einstellungen → Code → die Umgebung bearbeiten, in der deine Sitzungen laufen →
          <strong> „Secret hinzufügen“</strong>.
        </li>
        <li>
          Secret-Typ <strong>Bearer</strong>; erlaubte Website, Pfad-Präfix und Wert von oben eintragen.
          Header-Name <code>Authorization</code>, Präfix <code>Bearer</code> — der Wert ist nur der Schlüssel.
        </li>
        <li>
          Unter <strong>Umgebungsvariablen</strong> die Zeile <code>KS_BELEG_URL=…</code> einfügen.
        </li>
        <li>Ab der nächsten Sitzung legt „Sitzung abschließen“ den Beleg selbst ab.</li>
      </ol>
      <p className="text-xs text-muted-foreground">
        Den Schlüssel nicht als Umgebungsvariable eintragen: Dort könnte die Sitzung ihn lesen. Als Secret
        hängt Claude ihn nur an Anfragen an diese eine Adresse an.
      </p>
    </div>
  )
}
