"use client"

/** Ein Gast mit Speicher und Ordner; Entfernen fragt nach. */

import { Folder } from "lucide-react"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger, Button,
} from "@ks/ui"
import type { GastPlatzZeile } from "@/types/gast-library"

interface Props {
  p: GastPlatzZeile
  laeuft: boolean
  onAendern: () => void
  onEntfernen: () => void
}

export function GastPlatzKarte({ p, laeuft, onAendern, onEntfernen }: Props) {
  return (
    <li className="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1 break-words">
        <p className="font-medium">{p.name}</p>
        <p className="flex items-start gap-2 text-sm text-muted-foreground"><Folder className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span className="min-w-0 break-words">{p.speicher ?? "Speicher nicht mehr vorhanden"}: {p.ordner}</span></p>
        {p.arbeitetMit ? null : <p className="text-sm">Arbeitet in keiner deiner Libraries mehr mit und kann deshalb gerade nichts Neues anlegen.</p>}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {p.arbeitetMit ? <Button type="button" variant="outline" disabled={laeuft} onClick={onAendern}>Ordner ändern</Button> : null}
        <AlertDialog>
          <AlertDialogTrigger asChild><Button type="button" variant="outline" disabled={laeuft}>Entfernen …</Button></AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{p.name} als Gast entfernen?</AlertDialogTitle>
              <AlertDialogDescription className="text-[15px]">
                {p.name} kann dann keine neuen Libraries mehr in deinem Speicher anlegen. Vorhandene laufen weiter, bis du dort den Zugriff beendest. Es werden keine Dateien gelöscht.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Abbrechen</AlertDialogCancel>
              <AlertDialogAction onClick={onEntfernen}>Entfernen</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </li>
  )
}
