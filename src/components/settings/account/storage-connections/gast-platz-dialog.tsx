"use client"

/** Gast wählen, Speicher wählen, Ordner wählen (ADR 0017); auch zum Ändern des Ordners. */

import { useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Label } from "@ks/ui"
import { rufe } from "@/components/einladung/anfrage"
import type { GastgeberAnsicht, GastPlatzEingabe, GastPlatzZeile } from "@/types/gast-library"
import type { StorageConnectionSummary } from "@/types/storage-connection"
import { OrdnerWahl } from "./ordner-wahl"

interface Props {
  platz: GastPlatzZeile | null
  waehlbar: GastgeberAnsicht["waehlbar"]
  speicher: StorageConnectionSummary[]
  onGespeichert: (neu: GastgeberAnsicht) => void
  onSchliessen: () => void
}

const FELD = "h-10 w-full rounded-md border bg-background px-2 text-[15px]"

export function GastPlatzDialog({ platz, waehlbar, speicher, onGespeichert, onSchliessen }: Props) {
  const [person, setPerson] = useState(platz?.person ?? "")
  const [verbindungId, setVerbindungId] = useState(() => {
    if (platz && speicher.some((s) => s.id === platz.verbindungId)) return platz.verbindungId
    return speicher.length === 1 ? speicher[0].id : ""
  })
  const [ordner, setOrdner] = useState("")
  const speichern = useMutation({
    mutationFn: () => rufe<GastgeberAnsicht>("/api/account/gastgeber/plaetze", "POST", { person, verbindungId, ordner } satisfies GastPlatzEingabe),
    onSuccess: onGespeichert,
  })
  return (
    <Dialog open onOpenChange={(offen) => { if (!offen) onSchliessen() }}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{platz ? `Ordner für ${platz.name} ändern` : "Gast hinzufügen"}</DialogTitle>
          <DialogDescription>
            {platz ? "Das gilt für neue Libraries. Was schon angelegt ist, bleibt im alten Ordner." : "Wähle die Person und den Ordner, in dem ihre Libraries liegen sollen."}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1 text-[15px]">
          {platz ? null : (
            <div className="grid gap-2">
              <Label htmlFor="gast-person">Gast</Label>
              <select id="gast-person" className={FELD} value={person} onChange={(e) => setPerson(e.target.value)}>
                <option value="">Bitte wählen</option>
                {waehlbar.map((w) => <option key={w.person} value={w.person}>{w.name}</option>)}
              </select>
              <p className="text-sm text-muted-foreground">Zur Wahl stehen alle, die in einer deiner Libraries mitarbeiten.</p>
            </div>
          )}
          <div className="grid gap-2">
            <Label htmlFor="gast-speicher">Speicher</Label>
            <select id="gast-speicher" className={FELD} value={verbindungId} onChange={(e) => { setVerbindungId(e.target.value); setOrdner("") }}>
              <option value="">Bitte wählen</option>
              {speicher.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>
          {verbindungId ? <OrdnerWahl key={verbindungId} verbindungId={verbindungId} start={platz?.verbindungId === verbindungId ? platz.ordner : ""} onWahl={setOrdner} /> : null}
        </div>
        {speichern.error ? <p role="alert" className="text-[15px] text-destructive">{speichern.error.message}</p> : null}
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" disabled={speichern.isPending} onClick={onSchliessen}>Abbrechen</Button>
          <Button type="button" disabled={!person || !verbindungId || !ordner || ordner === platz?.ordner || speichern.isPending} onClick={() => speichern.mutate()}>
            {speichern.isPending ? "Wird gespeichert …" : "Speichern"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
