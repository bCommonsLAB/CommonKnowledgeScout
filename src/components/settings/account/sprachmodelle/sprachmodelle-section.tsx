"use client"

/**
 * Konto-Seite „Sprachmodelle": die globale Modell-Liste, aus der alle
 * Auswahlfelder schöpfen (Story-Modus, Library-Einstellungen Chat und
 * Transformation, Pipeline). Pflegen darf sie nur der Admin der Plattform
 * (`KS_ADMIN_EMAIL`); die Routen prüfen das selbst.
 */

import { useState } from "react"
import { Plus } from "lucide-react"
import { Button, Table, TableBody, TableHead, TableHeader, TableRow, TooltipProvider } from "@ks/ui"
import type { SprachmodellZeile } from "@/types/sprachmodell"
import { ModellBearbeitenDialog } from "./modell-bearbeiten-dialog"
import { ModellHinzufuegenDialog } from "./modell-hinzufuegen-dialog"
import { ModellVerwendungSection } from "./modell-verwendung-section"
import { ModellZeile } from "./modell-zeile"
import { useSprachmodelle } from "./use-sprachmodelle"
import { bestaetigungsText } from "./verwendung-warnung"

function verschoben(modelle: SprachmodellZeile[], von: number, nach: number): string[] {
  const ids = modelle.map((m) => m.modelId)
  const [eintrag] = ids.splice(von, 1)
  ids.splice(nach, 0, eintrag)
  return ids
}

export function SprachmodelleSection() {
  const { daten, ladeFehler, verwendungen, verwendungFehler, beschaeftigt, hinzufuegen, aendern, ordnen, loeschen, probe } = useSprachmodelle()
  const [hinzufuegenOffen, setHinzufuegenOffen] = useState(false)
  const [bearbeiten, setBearbeiten] = useState<SprachmodellZeile | null>(null)
  const modelle = daten?.modelle ?? []
  // Vor Abschalten/Loeschen: nennt Libraries, die das Modell noch eingestellt haben (warnt, blockiert nicht).
  const bestaetigt = (aktion: "loeschen" | "abschalten", modell: SprachmodellZeile): boolean => {
    const text = bestaetigungsText(aktion, modell, verwendungen, verwendungFehler)
    return text === null || window.confirm(text)
  }

  return (
    <TooltipProvider delayDuration={200}>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-muted-foreground">
            Gilt für alle Bibliotheken. Das erste aktive Modell ist die Vorgabe für neue Besucher im
            Story-Modus. Preise je 1 Mio. Token (Eingabe / Ausgabe) laut OpenRouter.
          </p>
          <Button type="button" size="sm" className="whitespace-nowrap shrink-0" disabled={!daten} onClick={() => setHinzufuegenOffen(true)} title="Modell hinzufügen">
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Modell hinzufügen</span>
          </Button>
        </div>

        {ladeFehler && <p className="text-sm text-destructive">Liste nicht geladen: {ladeFehler}</p>}
        {!daten && !ladeFehler && <p className="text-sm text-muted-foreground">Lädt…</p>}
        {daten?.katalogFehler && (
          <p className="text-sm text-destructive">OpenRouter-Katalog nicht erreichbar, Preise fehlen: {daten.katalogFehler}</p>
        )}

        {daten?.abgeschaltet && daten.abgeschaltet.length > 0 && (
          <p className="text-sm text-destructive" role="status" data-modelle-abgeschaltet>
            Soeben abgeschaltet, weil OpenRouter sie nicht mehr anbietet: {daten.abgeschaltet.join(", ")}
          </p>
        )}
        {daten?.letztesAktives && (
          <p className="text-sm text-destructive" role="alert">
            {daten.letztesAktives} wird von OpenRouter nicht mehr angeboten, ist aber das letzte aktive Modell. Bitte ein anderes proben und aktiv schalten.
          </p>
        )}

        {daten && (
          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Pos.</TableHead>
                  <TableHead>Modell</TableHead>
                  <TableHead>Preis</TableHead>
                  <TableHead className="hidden xl:table-cell">Kontext</TableHead>
                  <TableHead>Probe</TableHead>
                  <TableHead>Aktiv</TableHead>
                  <TableHead><span className="sr-only">Bearbeiten und löschen</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {modelle.map((modell, index) => (
                  <ModellZeile
                    key={modell.modelId}
                    modell={modell}
                    position={index + 1}
                    istErste={index === 0}
                    istLetzte={index === modelle.length - 1}
                    beschaeftigt={beschaeftigt !== null}
                    onHoch={() => void ordnen(verschoben(modelle, index, index - 1))}
                    onRunter={() => void ordnen(verschoben(modelle, index, index + 1))}
                    onProbe={() => void probe(modell.modelId)}
                    onSchalter={(aktiv) => {
                      if (aktiv || bestaetigt("abschalten", modell)) void aendern(modell.modelId, { isActive: aktiv })
                    }}
                    onBearbeiten={() => setBearbeiten(modell)}
                    onLoeschen={() => {
                      if (bestaetigt("loeschen", modell)) void loeschen(modell.modelId)
                    }}
                  />
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {beschaeftigt && <p className="text-xs text-muted-foreground">Arbeitet an {beschaeftigt}…</p>}

        <ModellVerwendungSection verwendungen={verwendungen} fehler={verwendungFehler} />
      </div>

      <ModellHinzufuegenDialog
        offen={hinzufuegenOffen}
        onOffenChange={setHinzufuegenOffen}
        onHinzufuegen={async (modelId) => (await hinzufuegen(modelId)) !== null}
      />
      <ModellBearbeitenDialog
        modell={bearbeiten}
        onSchliessen={() => setBearbeiten(null)}
        onSpeichern={async (modelId, aenderung) => (await aendern(modelId, aenderung)) !== null}
      />
    </TooltipProvider>
  )
}
