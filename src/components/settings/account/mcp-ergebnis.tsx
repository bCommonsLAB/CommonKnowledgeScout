"use client"

/**
 * @fileoverview Letzter Schritt von „Neue Verbindung“: Zugangsdaten und Anleitung je Weg.
 */

import { Button } from '@ks/ui'
import { CopyRow } from "./mcp-copy-row"
import { speicherePlugin, type McpErgebnis } from "./mcp-schluessel-anlegen"

interface McpErgebnisProps {
  ergebnis: McpErgebnis
  onError: (message: string | null) => void
}

const KASTEN = "rounded-lg border border-amber-500/50 bg-amber-500/5 p-3 space-y-3"
const SCHRITTE = "list-decimal pl-5 space-y-1 text-muted-foreground"
const EINMALIG = "Jetzt kopieren — der Schlüssel wird nur dieses eine Mal angezeigt."

function Konnektor({ ergebnis, onError }: { ergebnis: Extract<McpErgebnis, { weg: "konnektor" }>; onError: McpErgebnisProps["onError"] }) {
  return (
    <>
      <div className={KASTEN}>
        <p className="text-xs font-medium">{EINMALIG}</p>
        <CopyRow label="Name" value="KnowledgeScout" onError={onError} />
        <CopyRow label="MCP-Server-URL" value={ergebnis.serverUrl} onError={onError} />
        <CopyRow label="Request-Header: Name" value={ergebnis.headerName} onError={onError} />
        <CopyRow label="Request-Header: Wert" value={ergebnis.headerValue} onError={onError} />
      </div>
      <ol className={SCHRITTE}>
        <li>In Claude: Einstellungen → Konnektoren → <strong>„Benutzerdefinierten Konnektor hinzufügen“</strong>.</li>
        <li>Name und MCP-Server-URL eintragen, dann „Weiter“.</li>
        <li>Bei der Anmeldung <strong>„Keine Anmeldung“</strong> wählen — KnowledgeScout nutzt hier kein OAuth.</li>
        <li>
          Unter <strong>„Request-Header“</strong> einen Header anlegen: Name und Wert von oben (der Wert beginnt
          mit <code>Bearer</code>, danach ein Leerzeichen und der Schlüssel).
        </li>
        <li>Speichern und den Konnektor im Gespräch über „+“ → Konnektoren einschalten.</li>
      </ol>
    </>
  )
}

function Plugin({ ergebnis }: { ergebnis: Extract<McpErgebnis, { weg: "plugin" }> }) {
  return (
    <>
      <div className={KASTEN}>
        <p className="text-xs font-medium">
          Die Datei <code>knowledgescout-plugin.zip</code> wurde heruntergeladen. Sie enthält deinen persönlichen
          Schlüssel: nicht weitergeben und in Claude nicht mit anderen teilen.
        </p>
        <Button variant="outline" size="sm" onClick={() => speicherePlugin(ergebnis.datei)}>Noch einmal speichern</Button>
      </div>
      <ol className={SCHRITTE}>
        <li>In Claude die Plugins öffnen und <strong>„Plugin hochladen“</strong> („Upload a plugin“) wählen.</li>
        <li>Die Datei hineinziehen, ohne sie zu entpacken, und hochladen.</li>
        <li>Eine neue Sitzung beginnen und nach deinen Bibliotheken fragen.</li>
      </ol>
      <p className="text-xs text-muted-foreground">
        Fehlen die Werkzeuge danach, nimm stattdessen den Konnektor und widerrufe diesen Schlüssel in der Liste.
      </p>
    </>
  )
}

function Belege({ ergebnis, onError }: { ergebnis: Extract<McpErgebnis, { weg: "belege" }>; onError: McpErgebnisProps["onError"] }) {
  return (
    <>
      <div className={KASTEN}>
        <p className="text-xs font-medium">{EINMALIG}</p>
        <p className="text-xs text-muted-foreground">Ins Fenster „Secret hinzufügen“ (Secret-Typ Bearer):</p>
        <CopyRow label="Erlaubte Websites" value={ergebnis.host} onError={onError} />
        <CopyRow label="Pfad-Präfixe" value={ergebnis.pfad} onError={onError} />
        <CopyRow label="Wert (Header Authorization, Präfix Bearer)" value={ergebnis.schluessel} onError={onError} />
        <p className="text-xs text-muted-foreground">Unter Umgebungsvariablen derselben Umgebung (nicht geheim):</p>
        <CopyRow label="Umgebungsvariable" value={`KS_BELEG_URL=${ergebnis.belegUrl}`} onError={onError} />
      </div>
      <ol className={SCHRITTE}>
        <li>
          In Claude: Einstellungen → Code → die Umgebung bearbeiten, in der deine Sitzungen laufen →
          <strong> „Secret hinzufügen“</strong>.
        </li>
        <li>
          Secret-Typ <strong>Bearer</strong>; erlaubte Website, Pfad-Präfix und Wert von oben eintragen.
          Header-Name <code>Authorization</code>, Präfix <code>Bearer</code> — der Wert ist nur der Schlüssel.
        </li>
        <li>Unter <strong>Umgebungsvariablen</strong> die Zeile <code>KS_BELEG_URL=…</code> einfügen.</li>
        <li>Ab der nächsten Sitzung legt „Sitzung abschließen“ den Beleg selbst ab.</li>
      </ol>
      <p className="text-xs text-muted-foreground">
        Den Schlüssel nicht als Umgebungsvariable eintragen: Dort könnte die Sitzung ihn lesen. Als Secret
        hängt Claude ihn nur an Anfragen an diese eine Adresse an.
      </p>
    </>
  )
}

export function McpErgebnisAnsicht({ ergebnis, onError }: McpErgebnisProps) {
  switch (ergebnis.weg) {
    case "konnektor":
      return <Konnektor ergebnis={ergebnis} onError={onError} />
    case "plugin":
      return <Plugin ergebnis={ergebnis} />
    case "belege":
      return <Belege ergebnis={ergebnis} onError={onError} />
    default: {
      const unbekannt: never = ergebnis
      throw new Error(`Unbekanntes Ergebnis: ${JSON.stringify(unbekannt)}`)
    }
  }
}
