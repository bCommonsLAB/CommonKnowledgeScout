"use client"

/**
 * Wie ein Feld von Personen mit dem Zusatz „Feldpflege“ geändert wird
 * (Spalte im Facetten-Editor). Nicht pflegbare Facetten sind gesperrt; ist dort
 * trotzdem etwas gesetzt, lässt es sich noch abwählen.
 */

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ks/ui"
import { PFLEGE_ARTEN, pflegeHindernis, type PflegeArt } from "@/lib/chat/facet-pflege"

const NEIN = "nein"
const TEXT = new Map<string, string>([
  [NEIN, "nein"],
  ["auswahl", "nur Auswahl"],
  ["auswahl-und-neu", "Auswahl und neu"],
])

interface FacetPflegeWahlProps {
  facet: { metaKey: string; type?: string; pflege?: PflegeArt }
  onChange: (pflege: PflegeArt | undefined) => void
}

export function FacetPflegeWahl({ facet, onChange }: FacetPflegeWahlProps) {
  const hindernis = pflegeHindernis(facet)
  return (
    <Select
      value={facet.pflege ?? NEIN}
      disabled={hindernis !== null && facet.pflege === undefined}
      onValueChange={(wert) => {
        // Radix meldet beim Neuaufbau leere Werte; nur bekannte zählen.
        if (wert === NEIN) onChange(undefined)
        else if (PFLEGE_ARTEN.includes(wert as PflegeArt)) onChange(wert as PflegeArt)
      }}
    >
      <SelectTrigger className="h-8 w-full text-xs" title={hindernis ?? "Ändern in der Galerie über eine Auswahlliste"}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {[NEIN, ...PFLEGE_ARTEN].map((art) => (
          <SelectItem key={art} value={art}>{TEXT.get(art)}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
