"use client"

/**
 * Monat der Kosten-Seiten: steht in der Adresse (`?month=JJJJ-MM`, nuqs), ohne
 * Angabe gilt der laufende. Geteilt von „Kosten" und „Belege".
 */

import { ChevronLeft, ChevronRight } from "lucide-react"
import { parseAsString, useQueryState } from "nuqs"
import { Button } from "@ks/ui"
import { monatVerschieben, monatsName } from "@/lib/verbrauch/format"
import { aktuellerMonat } from "@/lib/verbrauch/rechnen"

const MONAT = /^\d{4}-(0[1-9]|1[0-2])$/

export interface MonatWahl {
  monat: string
  /** false = die Adresse nennt keinen Monat der Form JJJJ-MM; die Route antwortet dann mit 400 und der Meldung. */
  gueltig: boolean
  laufend: string
  /** „November 2026"; bei ungültigem Monat die Angabe selbst. */
  monatName: string
  setMonat: (monat: string | null) => void
}

export function useMonatWahl(): MonatWahl {
  const [angabe, setAngabe] = useQueryState("month", parseAsString)
  const laufend = aktuellerMonat()
  const monat = angabe ?? laufend
  const gueltig = MONAT.test(monat)
  return { monat, gueltig, laufend, monatName: gueltig ? monatsName(monat, "de-DE") : monat, setMonat: (wert) => void setAngabe(wert) }
}

/** `bisLaufend`: nicht über den laufenden Monat hinaus (Kosten); Belege dürfen auch künftige Monate zeigen. */
export function MonatsWechsler({ wahl, bisLaufend }: { wahl: MonatWahl; bisLaufend: boolean }) {
  const { monat, gueltig, laufend, monatName, setMonat } = wahl
  return (
    <div className="flex items-center gap-2">
      <Button type="button" variant="outline" size="icon" disabled={!gueltig} onClick={() => setMonat(monatVerschieben(monat, -1))} title="Vorheriger Monat">
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">Vorheriger Monat</span>
      </Button>
      <span className="min-w-36 text-center text-sm font-medium">{monatName}</span>
      <Button type="button" variant="outline" size="icon" disabled={!gueltig || (bisLaufend && monat >= laufend)} onClick={() => setMonat(monatVerschieben(monat, 1))} title="Nächster Monat">
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">Nächster Monat</span>
      </Button>
      {monat !== laufend && (
        <Button type="button" variant="ghost" size="sm" onClick={() => setMonat(null)}>Laufender Monat</Button>
      )}
    </div>
  )
}
