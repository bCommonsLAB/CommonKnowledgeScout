/**
 * Beschriftungen der Konto-Seite „Belege" (Welle K6). Reine Funktionen.
 */

import { geld } from "@/lib/verbrauch/admin-darstellung"
import type { BelegArt, BelegVerteilung, BelegZeile } from "@/types/kostenbeleg"

export const ART_NAMEN: Record<BelegArt, string> = {
  datenbank: "Datenbank",
  server: "Server",
  speicher: "Speicher",
  sprachmodelle: "Sprachmodelle",
  arbeit: "Arbeit",
  sonstiges: "Sonstiges",
}

export const VERTEILUNG_NAMEN: Record<BelegVerteilung, string> = {
  nach_platz: "nach belegtem Platz",
  nur_intern: "nur intern",
  nur_abgleich: "nur Abgleich",
}

/** „2026-11-01" → „01.11.2026". */
export function tagText(tag: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tag)
  if (!m) throw new Error(`Datum muss die Form JJJJ-MM-TT haben (hier: "${tag}")`)
  return `${m[3]}.${m[2]}.${m[1]}`
}

export function zeitraumText(b: Pick<BelegZeile, "von" | "bis">): string {
  return `${tagText(b.von)} – ${tagText(b.bis)}`
}

/** „12 Monate", „1 Monat", „1,5 Monate" — das Gewicht des Zeitraums. */
export function monateText(monate: number): string {
  const zahl = monate.toLocaleString("de-DE", { maximumFractionDigits: 2 })
  return `${zahl} ${monate === 1 ? "Monat" : "Monate"}`
}

/** Betrag einer Summe oder der Zustand „kein Beleg" — nie 0 statt „nichts erfasst". */
export function summeText(eur: number | null): string {
  return eur === null ? "kein Beleg" : geld(eur, "EUR")
}
