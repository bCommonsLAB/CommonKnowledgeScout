/**
 * @fileoverview Nachtrag und Hochrechnung am Verbrauch der Erschliessung
 * (MongoDB, Welle K5). Nachbar von `erschliessung-verbrauch-repo.ts`, dieselbe
 * Sammlung `erschliessung_verbrauch__<libraryId>`.
 *
 * Hochgerechnete Eintraege sind eigene Dokumente (`herkunft: 'hochgerechnet'`,
 * `aufrufe: []`, Block `hochrechnung`). Ein neuer Lauf ersetzt die aelteren:
 * ERST werden die neuen Dokumente geschrieben, DANN die der frueheren Laeufe
 * geloescht. Scheitert das Schreiben, bleibt die alte Schaetzung stehen;
 * scheitert das Loeschen, stehen beide da und der Fehler nennt es — gemessene
 * Eintraege fasst keine der Funktionen an.
 *
 * Die Lesewege gehen OHNE `createIndex` an die Sammlung: Vorschau und
 * Stichprobe lesen jede Library der Plattform und duerfen dort nichts anlegen.
 */

import type { VerbrauchAufruf, VerbrauchSchritt } from '@/lib/verbrauch/erschliessung-typen'
import type { VerbrauchHochrechnung } from '@/lib/verbrauch/hochrechnung-typen'
import {
  VERBRAUCH_AUSWERTUNG_MAX, getErschliessungVerbrauchCollection, getErschliessungVerbrauchCollectionNurLesen,
  type ErschliessungVerbrauchDocument,
} from './erschliessung-verbrauch-repo'

/** `process_id` aller gemessenen Aufrufe einer Library — ueber alle Jobs und Schritte. */
export async function leseGespeicherteProzessIds(libraryId: string): Promise<Set<string>> {
  const col = await getErschliessungVerbrauchCollectionNurLesen(libraryId)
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
  const col = await getErschliessungVerbrauchCollectionNurLesen(libraryId)
  const docs = await col
    .find({ herkunft: 'gemessen' }, { projection: { _id: 0, jobId: 1, schritt: 1, sourceItemId: 1, aufrufe: 1 } })
    .limit(VERBRAUCH_AUSWERTUNG_MAX + 1)
    .toArray()
  const eintraege = docs.slice(0, VERBRAUCH_AUSWERTUNG_MAX).map((d) => ({ jobId: d.jobId, schritt: d.schritt, sourceItemId: d.sourceItemId ?? null, aufrufe: d.aufrufe }))
  return { eintraege, abgeschnitten: docs.length > VERBRAUCH_AUSWERTUNG_MAX }
}

/** Hochgerechnete Eintraege einer Library (alle Laeufe, die noch stehen). */
export async function leseHochrechnungen(libraryId: string): Promise<ErschliessungVerbrauchDocument[]> {
  const col = await getErschliessungVerbrauchCollectionNurLesen(libraryId)
  return col.find({ herkunft: 'hochgerechnet' }, { projection: { _id: 0 } }).toArray()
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

export interface HochrechnungErsetzt {
  geschrieben: number
  /** Dokumente frueherer Laeufe, die entfernt wurden. */
  ersetzt: number
  /** Kennungen der abgeloesten Laeufe. */
  ersetzteLaeufe: string[]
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
 * entfernt; die Schaetzung des Vorgaengers bleibt dann die gueltige. Ein Lauf
 * ohne Posten ersetzt seinen Vorgaenger ebenfalls.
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
  const grund = (error: unknown) => (error instanceof Error ? error.message : String(error))
  if (docs.length > 0) {
    try {
      await col.insertMany(docs)
    } catch (error) {
      // Ein Teil kann schon stehen: wieder entfernen, sonst zaehlten die Sichten eine halbe Schaetzung als die juengste.
      try {
        await col.deleteMany({ herkunft: 'hochgerechnet', nachtragLauf: lauf })
      } catch (aufraeumen) {
        throw new Error(`Hochrechnung ${lauf}: Schreiben gescheitert (${grund(error)}), und der Teil-Lauf liess sich nicht entfernen (${grund(aufraeumen)}). Die Schaetzung dieser Library ist bis zum naechsten gelungenen Lauf unvollstaendig.`)
      }
      throw new Error(`Hochrechnung ${lauf}: Schreiben gescheitert (${grund(error)}). Der Teil-Lauf ist wieder entfernt; die Schaetzung des Vorgaengers gilt weiter.`)
    }
  }

  const aeltere = { herkunft: 'hochgerechnet' as const, nachtragLauf: { $lt: lauf } }
  try {
    const ersetzteLaeufe = (await col.distinct('nachtragLauf', aeltere)).filter((l): l is string => typeof l === 'string').sort()
    const geloescht = await col.deleteMany(aeltere)
    return { geschrieben: docs.length, ersetzt: geloescht.deletedCount, ersetzteLaeufe }
  } catch (error) {
    throw new Error(
      `Hochrechnung ${lauf}: ${docs.length} neue Eintraege sind geschrieben, die frueherer Laeufe liessen sich nicht entfernen (${grund(error)}). ` +
      'Die Sichten zaehlen nur den juengsten Lauf; der naechste gelungene Lauf raeumt auf.',
    )
  }
}
