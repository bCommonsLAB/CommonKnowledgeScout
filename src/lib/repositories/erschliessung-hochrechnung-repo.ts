/**
 * @fileoverview Nachtrag und Hochrechnung am Verbrauch der Erschliessung
 * (MongoDB, Welle K5). Nachbar von `erschliessung-verbrauch-repo.ts`, dieselbe
 * Sammlung `erschliessung_verbrauch__<libraryId>`.
 *
 * Hochgerechnete Eintraege sind eigene Dokumente (`herkunft: 'hochgerechnet'`,
 * `aufrufe: []`, Block `hochrechnung`). Ein neuer Lauf ersetzt alle aelteren:
 * ERST werden die neuen Dokumente geschrieben, DANN die der frueheren Laeufe
 * geloescht. Scheitert das Schreiben, bleibt die alte Schaetzung stehen;
 * scheitert das Loeschen, stehen beide da und der Fehler nennt es — gemessene
 * Eintraege fasst keine der Funktionen an.
 */

import type { VerbrauchAufruf, VerbrauchSchritt } from '@/lib/verbrauch/erschliessung-typen'
import type { VerbrauchHochrechnung } from '@/lib/verbrauch/hochrechnung-typen'
import {
  VERBRAUCH_AUSWERTUNG_MAX, getErschliessungVerbrauchCollection,
  type ErschliessungVerbrauchDocument,
} from './erschliessung-verbrauch-repo'

/** `process_id` aller gemessenen Aufrufe einer Library — ueber alle Jobs und Schritte. */
export async function leseGespeicherteProzessIds(libraryId: string): Promise<Set<string>> {
  const col = await getErschliessungVerbrauchCollection(libraryId)
  const ids = await col.distinct('aufrufe.prozessId', { herkunft: 'gemessen' })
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
  const col = await getErschliessungVerbrauchCollection(libraryId)
  const docs = await col
    .find({ herkunft: 'gemessen' }, { projection: { _id: 0, jobId: 1, schritt: 1, sourceItemId: 1, aufrufe: 1 } })
    .limit(VERBRAUCH_AUSWERTUNG_MAX + 1)
    .toArray()
  const eintraege = docs.slice(0, VERBRAUCH_AUSWERTUNG_MAX).map((d) => ({ jobId: d.jobId, schritt: d.schritt, sourceItemId: d.sourceItemId ?? null, aufrufe: d.aufrufe }))
  return { eintraege, abgeschnitten: docs.length > VERBRAUCH_AUSWERTUNG_MAX }
}

/** Hochgerechnete Eintraege einer Library (alle Laeufe, die noch stehen). */
export async function leseHochrechnungen(libraryId: string): Promise<ErschliessungVerbrauchDocument[]> {
  const col = await getErschliessungVerbrauchCollection(libraryId)
  return col.find({ herkunft: 'hochgerechnet' }, { projection: { _id: 0 } }).toArray()
}

/** Ein Posten der Hochrechnung, wie er gespeichert wird. */
export interface HochrechnungSchreiben {
  schritt: VerbrauchSchritt
  hochrechnung: VerbrauchHochrechnung
}

/** `nachtrag:<lauf>:<art>:<einheit>` — eindeutig je Lauf, Schritt, Art und Einheit (Index `{ jobId, schritt, herkunft }`). */
export function hochrechnungJobId(h: Pick<VerbrauchHochrechnung, 'lauf' | 'art' | 'einheit'>): string {
  return `nachtrag:${h.lauf}:${h.art ?? 'alle'}:${h.einheit}`
}

export interface HochrechnungErsetzt {
  geschrieben: number
  /** Dokumente frueherer Laeufe, die entfernt wurden. */
  ersetzt: number
  /** Kennungen der abgeloesten Laeufe. */
  ersetzteLaeufe: string[]
}

/**
 * Schreibt die Posten eines Laufs und loescht danach die hochgerechneten
 * Dokumente aller anderen Laeufe. Gemessene Eintraege bleiben unberuehrt
 * (jeder Filter nennt `herkunft: 'hochgerechnet'`).
 *
 * Ein Lauf ohne Posten ersetzt seinen Vorgaenger ebenfalls — dann gibt es
 * nichts mehr hochzurechnen.
 */
export async function ersetzeHochrechnung(libraryId: string, lauf: string, posten: ReadonlyArray<HochrechnungSchreiben>): Promise<HochrechnungErsetzt> {
  if (!libraryId || !lauf) throw new Error('Hochrechnung speichern: libraryId und lauf sind Pflicht')
  const fremd = posten.find((p) => p.hochrechnung.lauf !== lauf)
  if (fremd) throw new Error(`Hochrechnung speichern: Posten gehoert zu Lauf "${fremd.hochrechnung.lauf}", nicht zu "${lauf}"`)
  const col = await getErschliessungVerbrauchCollection(libraryId)
  const jetzt = new Date().toISOString()
  const docs = posten.map((p): ErschliessungVerbrauchDocument => ({
    libraryId, jobId: hochrechnungJobId(p.hochrechnung), schritt: p.schritt, sourceItemId: null,
    herkunft: 'hochgerechnet', nachtragLauf: lauf, hochrechnung: p.hochrechnung,
    zeit: p.hochrechnung.datum, aufrufe: [], createdAt: jetzt, updatedAt: jetzt,
  }))
  if (docs.length > 0) await col.insertMany(docs)

  const aeltere = { herkunft: 'hochgerechnet' as const, nachtragLauf: { $ne: lauf } }
  try {
    const ersetzteLaeufe = (await col.distinct('nachtragLauf', aeltere)).filter((l): l is string => typeof l === 'string')
    const geloescht = await col.deleteMany(aeltere)
    return { geschrieben: docs.length, ersetzt: geloescht.deletedCount, ersetzteLaeufe }
  } catch (error) {
    const grund = error instanceof Error ? error.message : String(error)
    throw new Error(
      `Hochrechnung ${lauf}: ${docs.length} neue Eintraege sind geschrieben, die frueherer Laeufe liessen sich nicht entfernen (${grund}). ` +
      'Bis zum naechsten gelungenen Lauf stehen beide da — die Summe der Schaetzungen ist so lange zu hoch.',
    )
  }
}
