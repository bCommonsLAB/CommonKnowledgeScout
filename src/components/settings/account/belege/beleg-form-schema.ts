/**
 * Formular „Beleg erfassen" (Welle K6): Werte des Formulars (Texte) und ihre
 * Übersetzung in die Eingabe der Route. Geprüft wird mit DEMSELBEN Schema wie
 * auf dem Server (`belegEingabeSchema`) — das Formular kennt keine eigenen
 * Regeln, nur das Lesen der Zahlen. Reine Funktionen, testbar ohne React.
 */

import { z } from "zod"
import { belegEingabeSchema, ERLAUBTE_VERTEILUNG, type BelegEingabe } from "@/lib/belege/beleg-schema"
import { BELEG_ARTEN, BELEG_VERTEILUNGEN, BELEG_WAEHRUNG, type BelegArt, type BelegVerteilung, type Kostenbeleg } from "@/types/kostenbeleg"

/** Wie der Betrag bei Arbeit erfasst wird. */
export const ERFASSUNGEN = ["betrag", "stunden"] as const

const felder = z.object({
  bezeichnung: z.string(),
  art: z.enum(BELEG_ARTEN),
  verteilung: z.enum(BELEG_VERTEILUNGEN),
  von: z.string(),
  bis: z.string(),
  erfassung: z.enum(ERFASSUNGEN),
  betrag: z.string(),
  stunden: z.string(),
  stundensatz: z.string(),
})

export type BelegFormularWerte = z.infer<typeof felder>
type Feld = keyof BelegFormularWerte

/** „1.234,50" oder „1234.5" → Zahl; leer → null; alles andere NaN (das Schema meldet es). */
export function zahlAusText(text: string): number | null {
  const roh = text.trim()
  if (roh === "") return null
  const normal = roh.includes(",") ? roh.replace(/\./g, "").replace(",", ".") : roh
  return /^\d+(\.\d+)?$/.test(normal) ? Number(normal) : Number.NaN
}

/** Formularwerte → Eingabe der Route. Bei „Stunden" geht kein Betrag mit: Der Server rechnet ihn. */
export function formularZuEingabe(w: BelegFormularWerte): BelegEingabe {
  const nachStunden = w.art === "arbeit" && w.erfassung === "stunden"
  return {
    bezeichnung: w.bezeichnung, art: w.art, von: w.von, bis: w.bis, waehrung: BELEG_WAEHRUNG, verteilung: w.verteilung,
    betragEur: nachStunden ? null : zahlAusText(w.betrag),
    stunden: nachStunden ? zahlAusText(w.stunden) : null,
    stundensatzEur: nachStunden ? zahlAusText(w.stundensatz) : null,
  }
}

const FELD_AUS_EINGABE: Record<string, Feld> = {
  bezeichnung: "bezeichnung", art: "art", von: "von", bis: "bis", verteilung: "verteilung", waehrung: "betrag",
  betragEur: "betrag", stunden: "stunden", stundensatzEur: "stundensatz",
}

export const belegFormularSchema = felder.superRefine((w, ctx) => {
  const ergebnis = belegEingabeSchema.safeParse(formularZuEingabe(w))
  if (ergebnis.success) return
  for (const issue of ergebnis.error.issues) {
    const feld = FELD_AUS_EINGABE[String(issue.path[0])]
    if (feld === undefined) throw new Error(`Formular „Beleg": Fehler an unbekanntem Feld "${String(issue.path[0])}"`)
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: [feld], message: issue.message })
  }
})

/** Stunden mal Stundensatz als Betrag; null, solange eine der beiden Zahlen fehlt. */
export function berechneterBetrag(w: Pick<BelegFormularWerte, "stunden" | "stundensatz">): number | null {
  const stunden = zahlAusText(w.stunden)
  const satz = zahlAusText(w.stundensatz)
  if (stunden === null || satz === null || !Number.isFinite(stunden) || !Number.isFinite(satz)) return null
  return Math.round(stunden * satz * 100) / 100
}

/** Die Verteilung, die nach einem Wechsel der Art gilt: die bisherige, wenn die Art sie zulässt, sonst die einzig erlaubte. */
export function verteilungFuerArt(art: BelegArt, bisher: BelegVerteilung): BelegVerteilung {
  const erlaubt = ERLAUBTE_VERTEILUNG[art]
  return erlaubt.includes(bisher) ? bisher : erlaubt[0]
}

const text = (zahl: number | null): string => (zahl === null ? "" : String(zahl).replace(".", ","))

/** Formularwerte eines bestehenden Belegs; `null` = neuer Beleg (nichts vorbelegt außer der Art). */
export function belegZuFormular(beleg: Kostenbeleg | null): BelegFormularWerte {
  if (!beleg) return { bezeichnung: "", art: "datenbank", verteilung: "nach_platz", von: "", bis: "", erfassung: "betrag", betrag: "", stunden: "", stundensatz: "" }
  const nachStunden = beleg.stunden !== null && beleg.stundensatzEur !== null
  return {
    bezeichnung: beleg.bezeichnung, art: beleg.art, verteilung: beleg.verteilung, von: beleg.von, bis: beleg.bis,
    erfassung: nachStunden ? "stunden" : "betrag",
    betrag: nachStunden ? "" : text(beleg.betragEur), stunden: text(beleg.stunden), stundensatz: text(beleg.stundensatzEur),
  }
}
