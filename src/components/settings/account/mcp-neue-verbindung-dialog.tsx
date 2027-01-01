"use client"

/**
 * @fileoverview Dialog „Neue Verbindung“: Weg, Name und Rechte waehlen, dann den Schluessel erzeugen.
 *
 * @description
 * Ein Schluessel entsteht erst mit dem Knopf am Ende, nachdem die Person die
 * Rechte gesehen hat (BR3: Vorgabe „Redaktion“). Danach zeigt derselbe Dialog
 * Zugangsdaten und Anleitung. Weil der Schluessel nur einmal sichtbar ist,
 * schliesst ein Klick daneben den Dialog dann nicht.
 */

import { useState } from "react"
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, Label } from '@ks/ui'
import { zuschnitt, type BereichId } from "@/lib/mcp/werkzeug-bereiche"
import { McpBereicheAuswahl } from "./mcp-bereiche-auswahl"
import { McpErgebnisAnsicht } from "./mcp-ergebnis"
import type { BereichsKatalog } from "./mcp-key-types"
import { legeSchluesselAn, speicherePlugin, type McpErgebnis, type McpWeg } from "./mcp-schluessel-anlegen"

interface McpNeueVerbindungDialogProps {
  katalog: BereichsKatalog
  onClose: () => void
  /** Nach dem Anlegen die Schluesselliste neu laden. */
  onChanged: () => Promise<void>
}

const WEGE: readonly { id: McpWeg; titel: string; text: string; name: string }[] = [
  { id: "konnektor", titel: "Konnektor", text: "Für Claude im Web, am Desktop und mobil. Adresse und Schlüssel einmal eintragen.", name: "Claude-Konnektor" },
  { id: "plugin", titel: "Plugin-Datei", text: "Für Claude Code und Cowork. Datei hochladen, nichts eintragen.", name: "Claude-Plugin" },
  { id: "belege", titel: "Nur Sitzungsbelege", text: "Für Claude Code im Web: Die Sitzung legt ihren Beleg selbst ins Archiv, sonst nichts.", name: "Cloud-Sitzungen (Belege)" },
]

export function McpNeueVerbindungDialog({ katalog, onClose, onChanged }: McpNeueVerbindungDialogProps) {
  const [weg, setWeg] = useState(WEGE[0])
  /** `null` = unveraendert, dann gilt der Vorschlag des Wegs. */
  const [eigenerName, setEigenerName] = useState<string | null>(null)
  const [bereiche, setBereiche] = useState<BereichId[]>(() => [...zuschnitt(katalog.vorgabe).bereiche])
  const [ergebnis, setErgebnis] = useState<McpErgebnis | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isWorking, setIsWorking] = useState(false)
  const name = eigenerName ?? weg.name

  const erzeugen = async () => {
    setIsWorking(true)
    setError(null)
    try {
      const neu = await legeSchluesselAn(weg.id, name, bereiche)
      setErgebnis(neu)
      if (neu.weg === "plugin") speicherePlugin(neu.datei)
      await onChanged()
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : String(createError))
    } finally {
      setIsWorking(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !isWorking) onClose() }}>
      <DialogContent
        className="max-h-[90vh] max-w-2xl overflow-y-auto text-sm"
        onInteractOutside={(event) => { if (ergebnis || isWorking) event.preventDefault() }}
      >
        <DialogHeader>
          <DialogTitle>{ergebnis ? `„${name}“ einrichten` : "Neue Verbindung"}</DialogTitle>
          <DialogDescription>
            {ergebnis
              ? "Der Schlüssel ist erzeugt. So kommt er in Claude."
              : "Wähle, wie sich Claude verbindet und was es darf. Der Schlüssel entsteht erst am Ende."}
          </DialogDescription>
        </DialogHeader>

        {ergebnis ? (
          <McpErgebnisAnsicht ergebnis={ergebnis} onError={setError} />
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="Art der Verbindung">
              {WEGE.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  aria-pressed={weg.id === w.id}
                  aria-label={w.titel}
                  disabled={isWorking}
                  onClick={() => setWeg(w)}
                  className={`rounded-md border p-3 text-left ${weg.id === w.id ? "border-primary bg-muted" : "hover:bg-muted/50"}`}
                >
                  <span className="block font-medium">{w.titel}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{w.text}</span>
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <Label htmlFor="mcp-verbindung-name">Name der Verbindung</Label>
              <Input
                id="mcp-verbindung-name"
                value={name}
                onChange={(event) => setEigenerName(event.target.value)}
                maxLength={60}
                disabled={isWorking}
              />
            </div>

            {weg.id === "belege" ? (
              <p className="text-muted-foreground">Dieser Schlüssel darf nur Belege ablegen, die Werkzeuge bleiben zu.</p>
            ) : (
              <div className="space-y-3">
                <div>
                  <p className="font-medium">Was darf diese Verbindung?</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Gilt für alle deine Bibliotheken, aber nie mehr, als du dort selbst darfst. Du kannst es später
                    in der Liste ändern.
                  </p>
                </div>
                <McpBereicheAuswahl katalog={katalog} value={bereiche} onChange={setBereiche} disabled={isWorking} />
              </div>
            )}
          </>
        )}

        {error && <p role="alert" className="text-destructive">{error}</p>}

        <DialogFooter>
          {ergebnis ? (
            <Button onClick={onClose} disabled={isWorking}>Fertig</Button>
          ) : (
            <>
              <Button variant="outline" onClick={onClose} disabled={isWorking}>Abbrechen</Button>
              <Button onClick={erzeugen} disabled={isWorking || name.trim() === ""}>
                {weg.id === "plugin" ? "Plugin herunterladen" : "Schlüssel erzeugen"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
