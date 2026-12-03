/**
 * @fileoverview Verbrauch der Erschliessung (MongoDB, Welle K4).
 *
 * Ein Dokument je Job und Schritt in `erschliessung_verbrauch__<libraryId>`.
 * Eigene Sammlung, weil Job-Dokumente aufgeraeumt werden. Jeder Aufruf an den
 * Secretary haengt als Eintrag in `aufrufe`; Summen werden beim Lesen
 * gebildet (`summiereAufrufe`), damit parallele Aufrufe eines Schritts sich
 * keine Summe ueberschreiben.
 *
 * Idempotent je `jobId` + `schritt` + `prozessId`: Der `process_id` des
 * Secretary ist je Lauf eindeutig. Ein doppelt zugestellter Rueckruf wird
 * erkannt und nicht zweimal gezaehlt; ein wiederholter Lauf desselben Jobs
 * traegt eine neue Kennung und zaehlt — er hat auch gekostet.
 */

import type { Collection } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'
import type { VerbrauchAufruf, VerbrauchHerkunft, VerbrauchSchritt } from '@/lib/verbrauch/erschliessung-typen'
import type { VerbrauchHochrechnung } from '@/lib/verbrauch/hochrechnung-typen'

export interface ErschliessungVerbrauchDocument {
  _id?: string
  libraryId: string
  jobId: string
  schritt: VerbrauchSchritt
  /** Quelldatei im Speicher der Library; `null`, wenn der Aufruf keine nannte. */
  sourceItemId: string | null
  herkunft: VerbrauchHerkunft
  /** Nur bei `hochgerechnet`: der Nachtrag-Lauf, aus dem der Eintrag stammt (K5). */
  nachtragLauf?: string
  /** Nur bei `hochgerechnet`: Menge, Preis je Einheit und Stichprobe der Schaetzung; `aufrufe` ist dann leer. */
  hochrechnung?: VerbrauchHochrechnung
  /** Zeit des letzten Aufrufs. */
  zeit: string
  aufrufe: VerbrauchAufruf[]
  createdAt: string
  updatedAt: string
}

export interface VerbrauchSchluessel {
  libraryId: string
  jobId: string
  schritt: VerbrauchSchritt
  sourceItemId: string | null
}

const collectionCache = new Map<string, Collection<ErschliessungVerbrauchDocument>>()
const indexCache = new Set<string>()

export function getErschliessungVerbrauchCollectionName(libraryId: string): string {
  return `erschliessung_verbrauch__${libraryId}`
}

async function getCol(libraryId: string): Promise<Collection<ErschliessungVerbrauchDocument>> {
  const name = getErschliessungVerbrauchCollectionName(libraryId)
  const cached = collectionCache.get(name)
  if (cached) return cached
  const col = await getCollection<ErschliessungVerbrauchDocument>(name)
  collectionCache.set(name, col)
  return col
}

async function ensureIndexes(libraryId: string): Promise<void> {
  const name = getErschliessungVerbrauchCollectionName(libraryId)
  if (indexCache.has(name)) return
  const col = await getCol(libraryId)
  await col.createIndex({ jobId: 1, schritt: 1, herkunft: 1 }, { unique: true })
  await col.createIndex({ zeit: -1 })
  indexCache.add(name)
}

/** Sammlung der Library mit ihren Indizes — NUR fuer Schreibwege des Nachtrags (K5): legt Indizes und damit die Sammlung an. */
export async function getErschliessungVerbrauchCollection(libraryId: string): Promise<Collection<ErschliessungVerbrauchDocument>> {
  await ensureIndexes(libraryId)
  return getCol(libraryId)
}

/**
 * Sammlung fuer reine Lesewege: ohne `createIndex`. Ein Lesen darf in einer
 * Library, die noch nichts gespeichert hat, keine leere Sammlung anlegen —
 * auch nicht in der Vorschau des Nachtrags, die jede Library der Plattform liest.
 */
export function getErschliessungVerbrauchCollectionNurLesen(libraryId: string): Promise<Collection<ErschliessungVerbrauchDocument>> {
  return getCol(libraryId)
}

function istDoppelterSchluessel(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 11000
}

/**
 * Haengt einen gemessenen Aufruf an den Eintrag von Job und Schritt.
 *
 * @returns `gespeichert`, oder `schon_vorhanden`, wenn dieser `prozessId` am
 *   Eintrag schon steht (doppelt zugestellter Rueckruf).
 */
export async function speichereVerbrauchAufruf(
  schluessel: VerbrauchSchluessel,
  aufruf: VerbrauchAufruf,
): Promise<'gespeichert' | 'schon_vorhanden'> {
  if (!schluessel.libraryId || !schluessel.jobId) throw new Error('Verbrauch speichern: libraryId und jobId sind Pflicht')
  if (!aufruf.prozessId) throw new Error('Verbrauch speichern: prozessId fehlt')
  await ensureIndexes(schluessel.libraryId)
  const col = await getCol(schluessel.libraryId)
  const jetzt = new Date().toISOString()
  const filter = { jobId: schluessel.jobId, schritt: schluessel.schritt, herkunft: 'gemessen' as const }
  const update = {
    $push: { aufrufe: aufruf },
    $set: { zeit: aufruf.zeit, updatedAt: jetzt },
    $setOnInsert: { libraryId: schluessel.libraryId, sourceItemId: schluessel.sourceItemId, createdAt: jetzt },
  }
  // Der Filter schliesst Eintraege aus, die diesen Aufruf schon tragen. Gibt es
  // den Eintrag MIT dem Aufruf, versucht der Upsert ein Einfuegen und scheitert
  // am eindeutigen Index — das ist „schon vorhanden". Zwei erste Aufrufe
  // zugleich laufen in denselben Fehler; der zweite Versuch trifft dann den Eintrag.
  for (let versuch = 0; versuch < 2; versuch += 1) {
    try {
      await col.updateOne({ ...filter, 'aufrufe.prozessId': { $ne: aufruf.prozessId } }, update, { upsert: true })
      return 'gespeichert'
    } catch (error) {
      if (!istDoppelterSchluessel(error)) throw error
      const vorhanden = await col.countDocuments({ ...filter, 'aufrufe.prozessId': aufruf.prozessId }, { limit: 1 })
      if (vorhanden > 0) return 'schon_vorhanden'
    }
  }
  throw new Error(`Verbrauch speichern: Eintrag ${schluessel.jobId}/${schluessel.schritt} liess sich nicht fortschreiben`)
}

export interface VerbrauchLesenFilter {
  jobId?: string
  /** ISO-8601, einschliesslich. */
  von?: string
  /** ISO-8601, ausschliesslich. */
  bis?: string
}

/** Eintraege einer Library, neueste zuerst. */
export async function leseErschliessungVerbrauch(
  libraryId: string,
  filter: VerbrauchLesenFilter = {},
  limit = 500,
): Promise<ErschliessungVerbrauchDocument[]> {
  const col = await getCol(libraryId)
  const query: Record<string, unknown> = {}
  if (filter.jobId) query.jobId = filter.jobId
  if (filter.von || filter.bis) {
    query.zeit = { ...(filter.von ? { $gte: filter.von } : {}), ...(filter.bis ? { $lt: filter.bis } : {}) }
  }
  return col.find(query, { projection: { _id: 0 } }).sort({ zeit: -1 }).limit(limit).toArray()
}

/** Obergrenze fuer die Auswertung einer ganzen Library; wird sie erreicht, sagt das Ergebnis es. */
export const VERBRAUCH_AUSWERTUNG_MAX = 20000

/**
 * Alle Eintraege einer Library fuer die Auswertung je Schritt (K7), gemessen
 * und hochgerechnet (K5), ohne die Kennung der Quelldatei. `abgeschnitten`
 * heisst: es gibt mehr als die Obergrenze, die Summen sind dann unvollstaendig.
 */
export async function leseErschliessungVerbrauchFuerAuswertung(
  libraryId: string,
): Promise<{ eintraege: Array<Pick<ErschliessungVerbrauchDocument, 'jobId' | 'schritt' | 'sourceItemId' | 'zeit' | 'aufrufe' | 'herkunft' | 'hochrechnung' | 'updatedAt'>>; abgeschnitten: boolean }> {
  const col = await getCol(libraryId)
  const eintraege = await col
    .find({ herkunft: { $in: ['gemessen', 'hochgerechnet'] } }, { projection: { _id: 0, jobId: 1, schritt: 1, sourceItemId: 1, zeit: 1, aufrufe: 1, herkunft: 1, hochrechnung: 1, updatedAt: 1 } })
    .sort({ zeit: -1 })
    .limit(VERBRAUCH_AUSWERTUNG_MAX + 1)
    .toArray()
  return { eintraege: eintraege.slice(0, VERBRAUCH_AUSWERTUNG_MAX), abgeschnitten: eintraege.length > VERBRAUCH_AUSWERTUNG_MAX }
}
