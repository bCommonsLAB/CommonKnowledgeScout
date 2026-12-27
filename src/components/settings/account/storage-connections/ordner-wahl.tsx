"use client"

/** Ordner auf einer eigenen Speicher-Verbindung wählen: hineingehen, zurück, oder einen neuen benennen. */

import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeft, Folder, Loader2 } from "lucide-react"
import { Button, Input, Label } from "@ks/ui"
import { rufe } from "@/components/einladung/anfrage"
import type { GastOrdnerEintrag } from "@/types/gast-library"

interface Props {
  verbindungId: string
  /** Pfad, mit dem die Auswahl beginnt; '' = oberste Ebene. */
  start: string
  /** Gewaehlter Pfad; '' = noch keiner. */
  onWahl: (pfad: string) => void
}

export function OrdnerWahl({ verbindungId, start, onWahl }: Props) {
  const [pfad, setPfad] = useState(start)
  const [neu, setNeu] = useState("")
  const { data, error, refetch } = useQuery({
    queryKey: ["gast-ordner-wahl", verbindungId, pfad], retry: false, refetchOnWindowFocus: false, gcTime: 0,
    queryFn: () => rufe<GastOrdnerEintrag[]>(`/api/account/gastgeber/ordner?${new URLSearchParams({ verbindung: verbindungId, pfad })}`),
  })
  const gewaehlt = neu.trim() ? `${pfad}/${neu.trim()}` : pfad
  // Was sich nicht oeffnen laesst, gilt nicht als gewaehlt.
  const gueltig = error ? "" : gewaehlt
  useEffect(() => onWahl(gueltig), [gueltig, onWahl])
  const gehe = (ziel: string) => { setPfad(ziel); setNeu("") }

  return (
    <div className="space-y-3">
      <p className="font-medium">Ordner</p>
      <div className="rounded-md border">
        <div className="flex items-center gap-2 border-b p-2">
          <Button type="button" variant="ghost" size="sm" disabled={!pfad} onClick={() => gehe(pfad.slice(0, pfad.lastIndexOf("/")))}><ArrowLeft className="mr-1 h-4 w-4" aria-hidden />Zurück</Button>
          <span className="min-w-0 break-words text-sm">{pfad || "Oberste Ebene"}</span>
        </div>
        <div className="max-h-52 overflow-y-auto p-1">
          {error ? (
            <div className="space-y-2 p-2">
              <p className="text-destructive">{error.message}</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>Noch einmal versuchen</Button>
                {pfad ? <Button type="button" variant="outline" size="sm" onClick={() => gehe("")}>Von vorne beginnen</Button> : null}
              </div>
            </div>
          ) : !data ? <p className="flex items-center gap-2 p-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Ordner werden geladen …</p>
            : data.length === 0 ? <p className="p-2 text-muted-foreground">Hier gibt es keine weiteren Ordner.</p>
            : (
              <ul>
                {data.map((o) => (
                  <li key={o.name}>
                    <button type="button" className="flex min-h-10 w-full items-center gap-2 rounded px-2 text-left hover:bg-muted" onClick={() => gehe(`${pfad}/${o.name}`)}>
                      <Folder className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /><span className="min-w-0 break-words">{o.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="gast-ordner-neu">Neuer Ordner hier drin (wenn du einen brauchst)</Label>
        <Input id="gast-ordner-neu" value={neu} disabled={Boolean(error)} onChange={(e) => setNeu(e.target.value)} />
      </div>
      <p aria-live="polite">{gueltig ? <>Gewählt: <strong className="break-words">{gueltig}</strong></> : "Noch kein Ordner gewählt. Klicke auf einen Ordner oder benenne einen neuen."}</p>
    </div>
  )
}
