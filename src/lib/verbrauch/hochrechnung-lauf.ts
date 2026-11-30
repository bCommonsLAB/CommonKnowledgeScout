/**
 * @fileoverview Altbestand einer Library hochrechnen (Welle K5, Teile 2–3):
 * Stichprobe lesen, Preise bilden, Bestand zaehlen, Posten schreiben.
 *
 * Laeuft nur im ausdruecklichen Nachtrag (Werkzeug `verbrauch_nachtragen`) —
 * laufende Jobs werden nie geschaetzt. Die Stichprobe ist plattformweit: Eine
 * einzelne Library hat kurz nach Beginn der Messung zu wenige gemessene Laeufe.
 * Aus fremden Libraries kommen nur Zahlen (Kosten, Mengen), keine Namen.
 *
 * Alles vor dem Schreiben ist reines Lesen ohne `createIndex`: Die Vorschau
 * legt in keiner Library etwas an.
 */

import { leseIngestierteFileIds, zaehleTwinBestand } from '@/lib/repositories/bestand-zaehlen'
import {
  ersetzeHochrechnung, leseGemessenenVerbrauch, leseHochrechnungen,
  type HochrechnungErsetzt, type HochrechnungSchreiben,
} from '@/lib/repositories/erschliessung-hochrechnung-repo'
import { einheitspreise, preisAngabe, type GemessenerEintrag } from './einheitspreise'
import type { VerbrauchSchritt } from './erschliessung-typen'
import { gemessenSchluessel, hochrechnungPlanen, type HochrechnungAuslass, type HochrechnungPosten } from './hochrechnung-planen'
import { quellArtAusName, rundeUsd, type QuellArt } from './hochrechnung-typen'

export interface HochrechnungAuftrag {
  libraryId: string
  /** Name der Index-Sammlung der Library (`getCollectionNameForLibrary`). */
  libraryKey: string
  vorschau: boolean
  /** Kennung dieses Laufs; wird Teil der gespeicherten Eintraege. */
  lauf: string
  /** Zeit des Laufs (ISO-8601, UTC). */
  jetzt: string
  /** Libraries der Stichprobe (plattformweit); die eigene gehoert dazu. */
  stichprobeLibraries: ReadonlyArray<string>
}

export interface HochrechnungErgebnis {
  lauf: string
  datum: string
  posten: HochrechnungPosten[]
  ausgelassen: HochrechnungAuslass[]
  /** Summe aller Posten in US-Dollar; `null`, wenn es keinen Posten gibt. */
  summeUsd: number | null
  preise: Array<ReturnType<typeof preisAngabe>>
  bestand: {
    quellen: number
    jeArt: Partial<Record<QuellArt, number>>
    mitTranskript: number
    transformationen: number
    ingestiert: number
    /** PDFs mit gespeicherter Seitenzahl bzw. Aufnahmen mit gespeicherter Dauer. */
    mitSeitenzahl: number
    /** Davon PDFs, deren Seitenzahl aus dem Feld `pages` einer Transformation stammt (vom Sprachmodell gelesen). */
    seitenAusTransformation: number
    mitDauer: number
  }
  /** `nichtGelesen` = fremde Libraries, deren Messwerte sich nicht lesen liessen; sie fehlen in der Stichprobe. */
  stichprobe: { libraries: number; librariesMitMesswerten: number; eintraege: number; abgeschnitten: number; nichtGelesen: number }
  /** Gemessene Eintraege der Library ohne Quell-Kennung, je Schritt: ihre Quellen sind nicht erkennbar und koennen zusaetzlich geschaetzt sein. */
  gemessenOhneQuelle: Partial<Record<VerbrauchSchritt, number>>
  /** Vorschau: was ein Lauf ersetzen wuerde; sonst: was ersetzt wurde. */
  vorgaenger: { laeufe: string[]; eintraege: number }
  geschrieben: HochrechnungErsetzt | null
}

function schreibPosten(p: HochrechnungPosten, lauf: string, datum: string): HochrechnungSchreiben {
  return {
    schritt: p.schritt,
    hochrechnung: {
      lauf, datum, art: p.art, einheit: p.einheit, menge: rundeUsd(p.menge), dokumente: p.dokumente,
      preisJeEinheitUsd: p.preis === null ? 0 : p.preis.preisUsd, kostenUsd: p.kostenUsd, ohneModell: p.ohneModell,
      stichprobe: p.preis === null ? { zeilen: 0, jobs: 0, menge: 0, libraries: 0 } : p.preis.stichprobe,
    },
  }
}

export async function rechneAltbestandHoch(a: HochrechnungAuftrag): Promise<HochrechnungErgebnis> {
  if (!a.stichprobeLibraries.includes(a.libraryId)) throw new Error(`Hochrechnung: Die Library ${a.libraryId} fehlt in ihrer eigenen Stichprobe`)

  // 1. Stichprobe: gemessene Eintraege aller Libraries.
  const stichprobe: GemessenerEintrag[] = []
  const gemessen = new Set<string>()
  const gemessenOhneQuelle: Partial<Record<VerbrauchSchritt, number>> = {}
  let mitMesswerten = 0
  let abgeschnitten = 0
  let nichtGelesen = 0
  for (const libraryId of a.stichprobeLibraries) {
    let gelesen: Awaited<ReturnType<typeof leseGemessenenVerbrauch>>
    try {
      gelesen = await leseGemessenenVerbrauch(libraryId)
    } catch (error) {
      // Die eigene Library muss lesbar sein. Eine fremde, die scheitert, fehlt in der Stichprobe — gezaehlt und gemeldet.
      if (libraryId === a.libraryId) throw error
      nichtGelesen += 1
      console.error('[verbrauch/hochrechnung] Stichprobe: Messwerte einer Library nicht gelesen:', error instanceof Error ? error.message : String(error))
      continue
    }
    if (gelesen.abgeschnitten) abgeschnitten += 1
    if (gelesen.eintraege.length > 0) mitMesswerten += 1
    for (const e of gelesen.eintraege) {
      stichprobe.push({ libraryId, jobId: e.jobId, schritt: e.schritt, aufrufe: e.aufrufe })
      if (libraryId !== a.libraryId) continue
      if (e.sourceItemId !== null) gemessen.add(gemessenSchluessel(e.sourceItemId, e.schritt))
      else gemessenOhneQuelle[e.schritt] = (gemessenOhneQuelle[e.schritt] ?? 0) + 1
    }
  }
  const preise = einheitspreise(stichprobe)

  // 2. Bestand zaehlen und planen.
  const [quellen, ingestiert, vorgaengerDocs] = await Promise.all([
    zaehleTwinBestand(a.libraryId),
    leseIngestierteFileIds(a.libraryKey, a.libraryId),
    leseHochrechnungen(a.libraryId),
  ])
  const plan = hochrechnungPlanen({ quellen, ingestiert, gemessen, preise })

  const jeArt: Partial<Record<QuellArt, number>> = {}
  for (const q of quellen) {
    const art = quellArtAusName(q.sourceName)
    jeArt[art] = (jeArt[art] ?? 0) + 1
  }

  // 3. Schreiben (nie in der Vorschau): erst neu, dann die Vorgaenger entfernen.
  const geschrieben = a.vorschau ? null : await ersetzeHochrechnung(a.libraryId, a.lauf, plan.posten.map((p) => schreibPosten(p, a.lauf, a.jetzt)))
  const vorgaengerLaeufe = [...new Set(vorgaengerDocs.flatMap((d) => (d.nachtragLauf ? [d.nachtragLauf] : [])))].sort()

  return {
    lauf: a.lauf,
    datum: a.jetzt,
    posten: plan.posten,
    ausgelassen: plan.ausgelassen,
    summeUsd: plan.posten.length === 0 ? null : rundeUsd(plan.posten.reduce((s, p) => s + p.kostenUsd, 0)),
    preise: preise.map(preisAngabe),
    bestand: {
      quellen: quellen.length,
      jeArt,
      mitTranskript: quellen.filter((q) => q.hatTranskript).length,
      transformationen: quellen.reduce((s, q) => s + q.transformationen, 0),
      ingestiert: new Set(ingestiert).size,
      mitSeitenzahl: quellen.filter((q) => q.seiten !== null && quellArtAusName(q.sourceName) === 'pdf').length,
      seitenAusTransformation: quellen.filter((q) => q.seitenAus === 'transformation' && quellArtAusName(q.sourceName) === 'pdf').length,
      mitDauer: quellen.filter((q) => q.sekunden !== null && quellArtAusName(q.sourceName) === 'aufnahme').length,
    },
    stichprobe: { libraries: a.stichprobeLibraries.length, librariesMitMesswerten: mitMesswerten, eintraege: stichprobe.length, abgeschnitten, nichtGelesen },
    gemessenOhneQuelle,
    vorgaenger: { laeufe: vorgaengerLaeufe, eintraege: vorgaengerDocs.length },
    geschrieben,
  }
}
