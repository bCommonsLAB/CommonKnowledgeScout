"use client"

import { Pencil, Trash2 } from "lucide-react"
import { Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ks/ui"
import { geld, zahl } from "@/lib/verbrauch/admin-darstellung"
import type { BelegZeile } from "@/types/kostenbeleg"
import { ART_NAMEN, VERTEILUNG_NAMEN, monateText, zeitraumText } from "./belege-texte"

interface BelegeTabelleProps {
  belege: BelegZeile[]
  monatName: string
  onBearbeiten: (beleg: BelegZeile) => void
  onLoeschen: (beleg: BelegZeile) => void
}

/** Alle Belege, jüngster Zeitraum zuerst (Figma E). */
export function BelegeTabelle({ belege, monatName, onBearbeiten, onLoeschen }: BelegeTabelleProps) {
  return (
    <div className="rounded-md border overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Beleg</TableHead>
            <TableHead>Art</TableHead>
            <TableHead>Zeitraum</TableHead>
            <TableHead className="text-right">Betrag</TableHead>
            <TableHead className="text-right">Je Monat</TableHead>
            <TableHead>Verteilung</TableHead>
            <TableHead><span className="sr-only">Aktionen</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {belege.length === 0 && (
            <TableRow>
              <TableCell colSpan={7} className="text-muted-foreground">
                Noch kein Beleg erfasst. Ohne Beleg hat kein Monat Kosten der Datenhaltung — das heißt „kein Beleg“, nicht 0 €.
              </TableCell>
            </TableRow>
          )}
          {belege.map((b) => (
            <TableRow key={b.id}>
              <TableCell className="font-medium">{b.bezeichnung}</TableCell>
              <TableCell>{ART_NAMEN[b.art]}</TableCell>
              <TableCell>
                {zeitraumText(b)}
                <span className="block text-xs text-muted-foreground">{monateText(b.monate)}</span>
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {geld(b.betragEur, "EUR")}
                {b.stunden !== null && b.stundensatzEur !== null && (
                  <span className="block text-xs text-muted-foreground">{zahl(b.stunden)} h × {geld(b.stundensatzEur, "EUR")}</span>
                )}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {geld(b.jeMonatEur, "EUR")}
                <span className="block text-xs text-muted-foreground">
                  {b.imMonatEur === null ? `nicht im ${monatName}` : `im ${monatName}: ${geld(b.imMonatEur, "EUR")}`}
                </span>
              </TableCell>
              <TableCell>{VERTEILUNG_NAMEN[b.verteilung]}</TableCell>
              <TableCell className="whitespace-nowrap text-right">
                <Button type="button" variant="ghost" size="icon" title="Bearbeiten" onClick={() => onBearbeiten(b)}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">Beleg „{b.bezeichnung}“ bearbeiten</span>
                </Button>
                <Button type="button" variant="ghost" size="icon" title="Löschen" onClick={() => onLoeschen(b)}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">Beleg „{b.bezeichnung}“ löschen</span>
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
