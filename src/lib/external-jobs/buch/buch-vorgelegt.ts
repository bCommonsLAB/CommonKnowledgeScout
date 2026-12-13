/**
 * @fileoverview Buch-Ergebnis aus vorgelegten Zusammenfassungen eines Agenten.
 *
 * @description
 * Gegenstueck zu `fuehreBuchAblaufAus` ohne Modellaufruf: Verzeichnis und
 * Zusammenfassungen kommen vom Agenten, Gerüst, Seiten, Ueberblick, Kapitel
 * und Verzeichnis entstehen im selben Code wie im Ablauf mit dem Secretary.
 *
 * Geprueft wird laut, nicht still:
 * - Schluessel, die der Plan nicht kennt → Fehler (alter Plan, Tippfehler).
 * - Fehlende Zusammenfassung → Fehler.
 * - Kuerzer als MIN_SAETZE Saetze → Fehler; mit `kurzAnnehmen` ein Befund
 *   (wie im Ablauf mit dem Secretary nach der Nachfrage).
 *
 * @module external-jobs/buch
 */

import { MIN_SAETZE, zaehleSaetze } from './buch-seiten'
import { baueBuchErgebnis, type BuchErgebnis } from './buch-ergebnis'
import { planeBuch, type BuchPlan } from './buch-plan'
import type { Zusammenfassung } from './buch-eingaben'

export interface VorgelegtesBuch {
  /** Eintraege des Inhaltsverzeichnisses, Form wie beim Gerüst-Aufruf. */
  verzeichnis: unknown
  zusammenfassungen: Record<string, Zusammenfassung>
}

export interface VorgelegtesBuchErgebnis {
  /** null, wenn Fehler vorliegen. */
  ergebnis: BuchErgebnis | null
  plan: BuchPlan
  fehler: string[]
}

/** Hoechstens so viele Schluessel je Meldung ausschreiben. */
const MAX_GENANNT = 40

function nenne(schluessel: string[]): string {
  const genannt = schluessel.slice(0, MAX_GENANNT).join(', ')
  return schluessel.length > MAX_GENANNT ? `${genannt} … (${schluessel.length} insgesamt)` : genannt
}

export function buchAusVorgelegtem(
  transkript: string, buch: VorgelegtesBuch, fensterZeichen: number, kurzAnnehmen: boolean,
): VorgelegtesBuchErgebnis {
  const geplant = planeBuch(transkript, buch.verzeichnis, fensterZeichen)
  const erwartet = new Set(geplant.plan.erwartet)
  const fehler: string[] = []
  const befunde = [...geplant.befunde]

  const unbekannt = Object.keys(buch.zusammenfassungen).filter((k) => !erwartet.has(k))
  if (unbekannt.length > 0) {
    fehler.push(`Zusammenfassungen mit Schlüsseln, die der Plan nicht kennt: ${nenne(unbekannt)}. Plan mit transformation_vorbereiten und demselben Verzeichnis neu holen.`)
  }
  const ergebnisse = new Map<string, Zusammenfassung>()
  const fehlend: string[] = []
  const kurz: string[] = []
  for (const k of geplant.plan.erwartet) {
    const z = buch.zusammenfassungen[k]
    if (!z || !z.summary.trim()) {
      fehlend.push(k)
      continue
    }
    ergebnisse.set(k, z)
    const saetze = zaehleSaetze(z.summary)
    if (saetze < MIN_SAETZE) kurz.push(`${k} (${saetze})`)
  }
  if (fehlend.length > 0) fehler.push(`Zusammenfassung fehlt für: ${nenne(fehlend)}.`)
  if (kurz.length > 0) {
    const text = `Zusammenfassung kürzer als ${MIN_SAETZE} Sätze (Schlüssel mit Satzzahl): ${nenne(kurz)}.`
    if (kurzAnnehmen) befunde.push(`vorgelegt: ${text}`)
    else fehler.push(`${text} Ergänzen — oder, wenn der Wortlaut nicht mehr hergibt, mit kurzAnnehmen: true vorlegen (steht dann als Befund im Job).`)
  }
  if (fehler.length > 0) return { ergebnis: null, plan: geplant.plan, fehler }
  const abschluss = baueBuchErgebnis({
    eintraege: geplant.geruest.eintraege, ergebnisse, seiten: geplant.seiten,
    vorspannBis: geplant.bereich.bisSeite, geruestSeiten: geplant.geruest.seiten, befunde, aufrufe: 0,
  })
  return { ergebnis: abschluss.ergebnis, plan: geplant.plan, fehler: [] }
}
