"use client"

/**
 * Konto-Seite „Belege" (Welle K6, Figma E): die Kostenbelege der Plattform.
 * Aus ihnen — und nur aus ihnen — kommen die Monatskosten der Datenhaltung.
 * Nur für den Admin (`KS_ADMIN_EMAIL`); die Routen prüfen das selbst.
 */

import { useState } from "react"
import Link from "next/link"
import { Plus } from "lucide-react"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, Button,
} from "@ks/ui"
import { zahl } from "@/lib/verbrauch/admin-darstellung"
import type { BelegZeile, Kostenbeleg } from "@/types/kostenbeleg"
import { KostenKachel } from "../kosten/kosten-kachel"
import { MonatsWechsler, useMonatWahl } from "../kosten/monats-wechsler"
import { BelegFormularDialog } from "./beleg-formular-dialog"
import { BelegeHinweis } from "./belege-hinweis"
import { BelegeTabelle } from "./belege-tabelle"
import { summeText } from "./belege-texte"
import { useBelegAktionen, useBelege } from "./use-belege"

const anzahl = (n: number): string => (n === 1 ? "aus 1 Beleg" : `aus ${zahl(n)} Belegen`)

export function BelegeSection() {
  const wahl = useMonatWahl()
  const { monat, monatName } = wahl
  const { daten, laedt, fehler } = useBelege(monat)
  const { speichern, loeschen } = useBelegAktionen()
  // undefined = Dialog zu, null = neuer Beleg.
  const [bearbeiten, setBearbeiten] = useState<Kostenbeleg | null | undefined>(undefined)
  const [zuLoeschen, setZuLoeschen] = useState<BelegZeile | null>(null)
  const s = daten?.summen ?? null

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonatsWechsler wahl={wahl} bisLaufend={false} />
        <Button type="button" onClick={() => setBearbeiten(null)}>
          <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
          Beleg erfassen
        </Button>
      </div>

      {fehler && <p className="text-sm text-destructive" role="alert">Belege nicht geladen: {fehler}</p>}
      {laedt && <p className="text-sm text-muted-foreground" role="status">Lädt…</p>}
      {loeschen.isError && <p className="text-sm text-destructive" role="alert">Löschen gescheitert: {loeschen.error.message}</p>}

      {daten && s && (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <KostenKachel
              titel={`Wird verteilt im ${monatName}`}
              wert={summeText(s.verteiltEur)}
              hinweise={[
                s.verteiltEur === null ? "kein Beleg „nach belegtem Platz“ für diesen Monat — nicht 0 €, nicht der Vormonat" : `${anzahl(s.verteiltBelege)}, nach belegtem Platz auf die Libraries`,
              ]}
            />
            <KostenKachel
              titel={`Nur intern im ${monatName}`}
              wert={summeText(s.internEur)}
              hinweise={[
                s.internEur === null ? null : anzahl(s.internBelege),
                s.arbeitEur === null ? null : `davon Arbeit: ${summeText(s.arbeitEur)}${s.arbeitStunden === null ? "" : ` · ${s.arbeitStunden.toLocaleString("de-DE")} Stunden`}`,
                "erfasst, aber weder verteilt noch öffentlich gezeigt",
              ]}
            />
            <KostenKachel
              titel={`Rechnungen Sprachmodelle im ${monatName}`}
              wert={summeText(s.sprachmodelleEur)}
              hinweise={[
                s.sprachmodelleEur === null ? null : anzahl(s.sprachmodelleBelege),
                "nur Abgleich: nie verteilt, schon je Frage und je Dokument gezählt",
                s.abgleichSonstEur === null ? null : `weitere Belege nur zum Abgleich: ${summeText(s.abgleichSonstEur)}`,
              ]}
            />
          </div>
          <p className="text-sm text-muted-foreground">
            Die Gegenprobe (Rechnungen der Sprachmodelle gegen das Gemessene) und die Verteilung auf die Libraries stehen unter{" "}
            <Link href={`/settings/account/kosten?month=${monat}`} className="underline hover:no-underline">Kosten →</Link>
          </p>
          <BelegeTabelle belege={daten.belege} monatName={monatName} onBearbeiten={(b) => setBearbeiten(b)} onLoeschen={setZuLoeschen} />
          <BelegeHinweis />
        </>
      )}

      <BelegFormularDialog
        open={bearbeiten !== undefined}
        onOpenChange={(offen) => { if (!offen) setBearbeiten(undefined) }}
        beleg={bearbeiten ?? null}
        onSubmit={async (eingabe) => { await speichern.mutateAsync({ id: bearbeiten?.id ?? null, eingabe }) }}
      />

      <AlertDialog open={zuLoeschen !== null} onOpenChange={(offen) => { if (!offen) setZuLoeschen(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Beleg „{zuLoeschen?.bezeichnung ?? ""}“ löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              Der Beleg wird entfernt. Die Monatskosten und die Anteile der Libraries ändern sich sofort für alle Monate seines
              Zeitraums — auch auf den öffentlichen Seiten. Das lässt sich nicht rückgängig machen.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (zuLoeschen) loeschen.mutate(zuLoeschen.id) }}>Löschen</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
