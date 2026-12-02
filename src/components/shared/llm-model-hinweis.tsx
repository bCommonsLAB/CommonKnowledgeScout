"use client"

/**
 * Hinweise unter dem Modell-Auswahlfeld: unbekanntes gespeichertes Modell
 * oder Ladefehler der Liste (siehe `llm-model-auswahl-stand.ts`).
 */

import { AlertTriangle } from "lucide-react"
import { SelectItem } from '@ks/ui'
import { UNBEKANNT_WARNUNG, ladeFehlerText, unbekannterEintragText, type ModellAuswahlHinweis } from "./llm-model-auswahl-stand"

/**
 * Eintrag fuer einen gespeicherten Wert, der nicht in der geladenen Liste steht —
 * damit das Feld ihn sichtbar zeigt statt leer. Markiert nur, wenn die Liste
 * geladen ist (`unbekannt`); bei einem Ladefehler steht die ID neutral da.
 */
export function FremderModellEintrag({ value, hinweis, className }: { value: string | null; hinweis: ModellAuswahlHinweis; className?: string }) {
  if (value === null) return null
  const unbekannt = hinweis.art === 'unbekannt'
  return (
    <SelectItem value={value} className={`${unbekannt ? 'text-destructive' : ''} ${className ?? ''}`} data-modell-fremd={hinweis.art}>
      {unbekannt ? unbekannterEintragText(value) : value}
    </SelectItem>
  )
}

export function ModellAuswahlHinweisText({ hinweis, kompakt = false }: { hinweis: ModellAuswahlHinweis; kompakt?: boolean }) {
  if (hinweis.art === 'keiner') return null
  const text = hinweis.art === 'unbekannt' ? UNBEKANNT_WARNUNG : ladeFehlerText(hinweis.meldung)
  return (
    <p role="alert" className={`flex items-start gap-1.5 text-destructive ${kompakt ? 'text-[11px]' : 'text-sm'}`} data-modell-hinweis={hinweis.art}>
      <AlertTriangle className={`${kompakt ? 'h-3 w-3' : 'h-4 w-4'} mt-0.5 shrink-0`} aria-hidden="true" />
      <span>{text}</span>
    </p>
  )
}
