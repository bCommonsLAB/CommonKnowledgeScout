"use client"

/**
 * @fileoverview Ordner dieses Rechners fuer eine Library „Dateien bei den
 * Helfern“ (Welle H3b): Pfad, Ergebnis der Kennungspruefung, Ordner waehlen.
 *
 * Erscheint nur, wenn das Oeffnen einen Stand fuer den Ordner geliefert hat;
 * die Oberflaeche fragt dafuer keinen Speichertyp ab.
 */
import { Button } from "@ks/ui"
import type { HelferStand } from "@/lib/verbindung/helfer-ordner"

interface Props {
  stand: HelferStand
  waehlt: boolean
  onWaehlen: () => void
}

export function HelferOrdnerStand({ stand, waehlt, onWaehlen }: Props) {
  return (
    <div className="mt-2 space-y-1 rounded-md border p-2 text-xs">
      <p className="break-all">
        <span className="text-muted-foreground">Ordner auf diesem Rechner: </span>
        {stand.ordner ?? "noch keiner gewählt"}
      </p>
      {stand.pruefung && (
        <p className={stand.frei ? "text-muted-foreground" : "text-destructive"}>{stand.pruefung.meldung}</p>
      )}
      {stand.ordner === null && (
        <p className="text-muted-foreground">Die Dateien dieser Bibliothek liegen bei den Helfern. Bitte den Ordner wählen, in dem sie auf diesem Rechner liegen.</p>
      )}
      {stand.libraryDatei && <p className="text-muted-foreground">Library-Datei im Ordner: {stand.libraryDatei}</p>}
      <Button variant="outline" size="sm" disabled={waehlt} onClick={onWaehlen}>
        {waehlt ? "Wählt…" : stand.ordner ? "Anderen Ordner wählen" : "Ordner wählen"}
      </Button>
    </div>
  )
}
