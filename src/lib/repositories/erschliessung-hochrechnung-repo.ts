/**
 * @fileoverview Nachtrag und Hochrechnung am Verbrauch der Erschliessung
 * (Welle K5). Nachbar von `erschliessung-verbrauch-repo.ts`, dieselbe Domaene;
 * gespeichert wird ueber deren Schnittstelle (MongoDB oder SQL, Welle P1).
 *
 * Hochgerechnete Eintraege sind eigene Dokumente (`herkunft: 'hochgerechnet'`,
 * `aufrufe: []`, Block `hochrechnung`). Ein neuer Lauf ersetzt die aelteren:
 * ERST werden die neuen Dokumente geschrieben, DANN die der frueheren Laeufe
 * geloescht. Scheitert das Schreiben, bleibt die alte Schaetzung stehen;
 * scheitert das Loeschen, stehen beide da und der Fehler nennt es — gemessene
 * Eintraege fasst keine der Funktionen an.
 * In SQL laeuft das Ersetzen in einer Transaktion (alles oder nichts).
 */

import 'server-only'
import type { VerbrauchAufruf, VerbrauchSchritt } from '@/lib/verbrauch/erschliessung-typen'
import type { VerbrauchHochrechnung } from '@/lib/verbrauch/hochrechnung-typen'
import {
  VERBRAUCH_AUSWERTUNG_MAX, erschliessungVerbrauchSpeicher, type ErschliessungVerbrauchDocument,
} from './erschliessung-verbrauch-repo'
import type { HochrechnungErsetzt } from './erschliessung-verbrauch-speicher'

export type { HochrechnungErsetzt } from './erschliessung-verbrauch-speicher'

/** `process_id` aller gemessenen Aufrufe einer Library — ueber alle Jobs und Schritte. */
export async function leseGespeicherteProzessIds(libraryId: string): Promise<Set<string>> {
  const ids = await (await erschliessungVerbrauchSpeicher(libraryId)).leseProzessIds(libraryId)
  return new Set(ids.filter((id): id is string => typeof id === 'string' && id !== ''))
}

export interface GemessenerVerbrauch {
  jobId: string
  schritt: VerbrauchSchritt
  sourceItemId: string | null
  aufrufe: VerbrauchAufruf[]
}

/** Gemessene Eintraege einer Library als Grundlage fuer Preise und „schon gemessen". */
export async function leseGemessenenVerbrauch(libraryId: string): Promise<{ eintraege: GemessenerVerbrauch[]; abgeschnitten: boolean }> {
  const docs = await (await erschliessungVerbrauchSpeicher(libraryId)).leseGemessene(libraryId, VERBRAUCH_AUSWERTUNG_MAX + 1)
  const eintraege = docs.slice(0, VERBRAUCH_AUSWERTUNG_MAX).map((d) => ({ jobId: d.jobId, schritt: d.schritt, sourceItemId: d.sourceItemId ?? null, aufrufe: d.aufrufe }))
  return { eintraege, abgeschnitten: docs.length > VERBRAUCH_AUSWERTUNG_MAX }
}

/** Hochgerechnete Eintraege einer Library (alle Laeufe, die noch stehen). */
export async function leseHochrechnungen(libraryId: string): Promise<ErschliessungVerbrauchDocument[]> {
  return (await erschliessungVerbrauchSpeicher(libraryId)).leseHochrechnungen(libraryId)
}

/** Ein Posten der Hochrechnung, wie er gespeichert wird. */
export interface HochrechnungSchreiben {
  schritt: VerbrauchSchritt
  hochrechnung: VerbrauchHochrechnung
}

/**
 * `nachtrag:<lauf>:<art>:<einheit>`, bei Posten mit Modell, Rueckfall bzw. geschaetzter Menge um diese
 * verlaengert — eindeutig je Lauf, Schritt und Posten (Index `{ jobId, schritt, herkunft }`).
 */
export function hochrechnungJobId(h: Pick<VerbrauchHochrechnung, 'lauf' | 'art' | 'einheit' | 'modell' | 'preisJeModell' | 'rueckfall' | 'mengeAus'>): string {
  const teile = [`nachtrag:${h.lauf}:${h.art ?? 'alle'}:${h.einheit}`]
  // Der Modellname ist kodiert: „:" und „/" in ihm koennten sonst zwei Posten dieselbe Kennung geben.
  if (h.modell !== undefined) teile.push(h.modell === null ? 'modell-unbekannt' : `modell=${encodeURIComponent(h.modell)}${h.preisJeModell === true ? '' : '/preis-alle'}`)
  if (h.rueckfall !== undefined && h.rueckfall !== null) teile.push(h.rueckfall)
  // Aufnahmen mit geschaetzter Dauer stehen neben denen mit gespeicherter: gleiche Art und Einheit, eigener Posten.
  if (h.mengeAus !== undefined) teile.push(`aus-${h.mengeAus}`)
  return teile.join(':')
}

/**
 * Schreibt die Posten eines Laufs und loescht danach die hochgerechneten
 * Dokumente AELTERER Laeufe. Gemessene Eintraege bleiben unberuehrt (jeder
 * Filter nennt `herkunft: 'hochgerechnet'`).
 *
 * Lauf-Kennungen beginnen mit einem sortierbaren Zeitstempel. Geloescht wird
 * nur, was VOR dem eigenen Lauf sortiert: Zwei Laeufe zugleich loeschen sich
 * so nicht gegenseitig — der aeltere laesst den juengeren stehen, und die
 * Sichten zaehlen ohnehin nur den juengsten.
 *
 * Scheitert das Schreiben mittendrin, wird der eigene Teil-Lauf wieder
 * entfernt (SQL: Transaktion); die Schaetzung des Vorgaengers bleibt dann die gueltige. Ein Lauf
 * ohne Posten ersetzt seinen Vorgaenger ebenfalls.
 */
export async function ersetzeHochrechnung(libraryId: string, lauf: string, posten: ReadonlyArray<HochrechnungSchreiben>): Promise<HochrechnungErsetzt> {
  if (!libraryId || !lauf) throw new Error('Hochrechnung speichern: libraryId und lauf sind Pflicht')
  const fremd = posten.find((p) => p.hochrechnung.lauf !== lauf)
  if (fremd) throw new Error(`Hochrechnung speichern: Posten gehoert zu Lauf "${fremd.hochrechnung.lauf}", nicht zu "${lauf}"`)
  const jetzt = new Date().toISOString()
  const docs = posten.map((p): ErschliessungVerbrauchDocument => ({
    libraryId, jobId: hochrechnungJobId(p.hochrechnung), schritt: p.schritt, sourceItemId: null,
    herkunft: 'hochgerechnet', nachtragLauf: lauf, hochrechnung: p.hochrechnung,
    zeit: p.hochrechnung.datum, aufrufe: [], createdAt: jetzt, updatedAt: jetzt,
  }))
  return (await erschliessungVerbrauchSpeicher(libraryId)).ersetzeHochrechnung(libraryId, lauf, docs)
}
