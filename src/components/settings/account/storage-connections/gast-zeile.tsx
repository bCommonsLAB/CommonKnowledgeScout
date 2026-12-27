"use client"

/** Eine Gast-Library in „Gäste in meinem Speicher“, mit Nachfrage vor dem Beenden. */

import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger, Badge, Button,
} from "@ks/ui"
import type { GastAktion, GastZeile } from "@/types/gast-library"

const datum = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" })

export function GastZeileKarte({ g, laeuft, onAktion }: { g: GastZeile; laeuft: boolean; onAktion: (aktion: GastAktion) => void }) {
  return (
    <li className="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1 break-words">
        <p className="font-medium">
          {g.library} <span className="font-normal text-muted-foreground">von {g.gast}</span>
          {g.beendetAm ? <Badge variant="secondary" className="ml-2">Zugriff beendet</Badge> : null}
          {g.oeffentlich ? <Badge variant="outline" className="ml-2">öffentlich sichtbar</Badge> : null}
        </p>
        <p className="text-sm text-muted-foreground">Ordner {g.ordner} · angelegt am {datum(g.angelegtAm)}{g.beendetAm ? ` · beendet am ${datum(g.beendetAm)}` : ""}</p>
      </div>
      {g.beendetAm ? (
        <Button type="button" variant="outline" className="shrink-0" disabled={laeuft} onClick={() => onAktion("erlauben")}>Wieder erlauben</Button>
      ) : (
        <AlertDialog>
          <AlertDialogTrigger asChild><Button type="button" variant="outline" className="shrink-0" disabled={laeuft}>Zugriff beenden …</Button></AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Zugriff auf „{g.library}“ beenden?</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-2 text-[15px]">
                  <p>{g.gast} und alle, die dort mitarbeiten, kommen in KnowledgeScout sofort nicht mehr an die Dateien. {g.gast} bekommt eine Nachricht.</p>
                  <p>Die Dateien bleiben in deinem Speicher. Was schon veröffentlicht ist, bleibt sichtbar. Du kannst den Zugriff später wieder erlauben.</p>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Abbrechen</AlertDialogCancel>
              <AlertDialogAction onClick={() => onAktion("beenden")}>Zugriff beenden</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </li>
  )
}
