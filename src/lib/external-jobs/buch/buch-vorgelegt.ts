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
 * - Stueck ohne Zusammenfassung und ohne `"inhalt": false` → Fehler.
 * - Teil mit Bestandteilen, die eine Zusammenfassung haben, aber ohne eigene
 *   → Fehler. Teil ohne solche Bestandteile MIT Zusammenfassung → Fehler:
 *   Sie koennte nur Titel nacherzaehlen (dieselbe Regel wie im Ablauf mit
 *   dem Secretary, `teilHatInhalt`).
 * - Kuerzer als MIN_SAETZE Saetze → Fehler; mit `kurzAnnehmen` ein Befund
 *   (wie im Ablauf mit dem Secretary nach der Nachfrage).
 *
 * @module external-jobs/buch
 */

import { MIN_SAETZE, zaehleSaetze } from './buch-seiten'
import { baueBuchErgebnis, type BuchErgebnis } from './buch-ergebnis'
import { planeBuch, type BuchPlan } from './buch-plan'
import { teilHatInhalt, type Zusammenfassung } from './buch-eingaben'
import { kapitelOhneInhalt } from './buch-inhalt'

export interface VorgelegtesBuch {
  /** Eintraege des Inhaltsverzeichnisses, Form wie beim Gerüst-Aufruf. */
  verzeichnis: unknown
  zusammenfassungen: Record<string, Zusammenfassung>
  /** Schluessel, die der Agent am Wortlaut als „ohne Inhalt" gemeldet hat (`"inhalt": false`). */
  ohneInhalt: string[]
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

  const ohne = new Set(buch.ohneInhalt)
  const unbekannt = [...Object.keys(buch.zusammenfassungen), ...ohne].filter((k) => !erwartet.has(k))
  if (unbekannt.length > 0) {
    fehler.push(`Zusammenfassungen mit Schlüsseln, die der Plan nicht kennt: ${nenne(unbekannt)}. Plan mit transformation_vorbereiten und demselben Verzeichnis neu holen.`)
  }
  const eintraege = geplant.geruest.eintraege
  const abschnitte = geplant.fenster.abschnitteJeKapitel
  const ergebnisse = new Map<string, Zusammenfassung>()
  const fehlend: string[] = []
  const kurz: string[] = []
  const nimm = (k: string): boolean => {
    const z = buch.zusammenfassungen[k]
    if (!z || !z.summary.trim()) return false
    ergebnisse.set(k, z)
    const saetze = zaehleSaetze(z.summary)
    if (saetze < MIN_SAETZE) kurz.push(`${k} (${saetze})`)
    return true
  }
  for (const s of geplant.plan.stuecke) if (!nimm(s.schluessel) && !ohne.has(s.schluessel)) fehlend.push(s.schluessel)
  // Teile in der Reihenfolge des Plans: erst ueberlange Kapitel, dann Kapitel mit Unterkapiteln.
  const ueberzaehlig: string[] = []
  for (const t of geplant.plan.teile) {
    const i = eintraege.findIndex((e) => `t${e.order}` === t.schluessel)
    if (teilHatInhalt(eintraege, i, ergebnisse, abschnitte.get(eintraege[i].order))) {
      if (!nimm(t.schluessel)) fehlend.push(t.schluessel)
    } else if (buch.zusammenfassungen[t.schluessel]?.summary.trim()) {
      ueberzaehlig.push(t.schluessel)
    }
  }
  if (fehlend.length > 0) fehler.push(`Zusammenfassung fehlt für: ${nenne(fehlend)}. Stücke ohne Fließtext (reine Listen) mit { "inhalt": false } melden; Teile brauchen eine, sobald ein Bestandteil eine hat.`)
  if (ueberzaehlig.length > 0) fehler.push(`Teile ohne einen Bestandteil mit Zusammenfassung bekommen selbst keine: ${nenne(ueberzaehlig)}. Weglassen.`)
  if (kurz.length > 0) {
    const text = `Zusammenfassung kürzer als ${MIN_SAETZE} Sätze (Schlüssel mit Satzzahl): ${nenne(kurz)}.`
    if (kurzAnnehmen) befunde.push(`vorgelegt: ${text}`)
    else fehler.push(`${text} Ergänzen — oder, wenn der Wortlaut nicht mehr hergibt, mit kurzAnnehmen: true vorlegen (steht dann als Befund im Job).`)
  }
  if (fehler.length === 0 && ergebnisse.size === 0) fehler.push('Kein Stück hat eine Zusammenfassung (alle als „ohne Inhalt" gemeldet); ohne Gliederung kein Ergebnis.')
  if (fehler.length > 0) return { ergebnis: null, plan: geplant.plan, fehler }
  const abschluss = baueBuchErgebnis({
    eintraege, ergebnisse, ohneInhalt: kapitelOhneInhalt(eintraege, abschnitte, ohne), seiten: geplant.seiten,
    vorspannBis: geplant.bereich.bisSeite, geruestSeiten: geplant.geruest.seiten, befunde, aufrufe: 0,
  })
  return { ergebnis: abschluss.ergebnis, plan: geplant.plan, fehler: [] }
}
