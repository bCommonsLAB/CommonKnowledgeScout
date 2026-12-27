"use client"

/** Eigener Ordner je Person im Gäste-Ordner (ADR 0017); der Gastgeber kann den Namen ändern. */

import { useState } from "react"
import { Button, Input, Label } from "@ks/ui"
import type { GastPerson } from "@/types/gast-library"

interface Props {
  gaesteOrdner: string
  personen: GastPerson[]
  laeuft: boolean
  fehler: string | null
  onSpeichern: (person: string, ordner: string) => void
}

export function GastOrdnerListe({ gaesteOrdner, personen, laeuft, fehler, onSpeichern }: Props) {
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <h5 className="font-medium">Ordner je Person</h5>
        <p className="text-muted-foreground">
          Jede Person bekommt in „{gaesteOrdner}“ einen eigenen Ordner für ihre Libraries. Du kannst den Namen ändern, am besten bevor sie anfängt:
          Was schon angelegt ist, bleibt im alten Ordner.
        </p>
      </div>
      {fehler ? <p role="alert" className="text-destructive">{fehler}</p> : null}
      {personen.length === 0 ? <p className="text-muted-foreground">In deinen Libraries arbeitet noch niemand mit.</p> : (
        <ul className="space-y-2">
          {personen.map((p) => <Zeile key={`${p.person}|${p.ordner}`} p={p} laeuft={laeuft} onSpeichern={(ordner) => onSpeichern(p.person, ordner)} />)}
        </ul>
      )}
    </div>
  )
}

function Zeile({ p, laeuft, onSpeichern }: { p: GastPerson; laeuft: boolean; onSpeichern: (ordner: string) => void }) {
  const [ordner, setOrdner] = useState(p.ordner)
  const id = `gast-ordner-${p.person}`
  return (
    <li className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-center">
      <Label htmlFor={id} className="break-words text-[15px] font-normal">{p.name}</Label>
      <Input id={id} value={ordner} onChange={(e) => setOrdner(e.target.value)} />
      <Button type="button" variant="outline" disabled={laeuft || !ordner.trim() || ordner.trim() === p.ordner} onClick={() => onSpeichern(ordner)}>Ändern</Button>
    </li>
  )
}
