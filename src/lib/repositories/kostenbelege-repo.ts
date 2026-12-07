/**
 * @fileoverview Repository der Kostenbelege (Welle K6).
 *
 * Plattformweit EINE Sammlung (`kostenbelege`), abweichend vom Muster „eine
 * Sammlung je Library": Ein Beleg gehoert keiner Library, er wird auf alle
 * verteilt. Zugriff nur hinter `pruefeKsAdmin()` bzw. ueber die Verteilung,
 * die nach aussen nur Betraege je Library gibt.
 */

import 'server-only'
import { randomUUID } from 'node:crypto'
import type { Collection } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'
import type { BelegDaten, Kostenbeleg } from '@/types/kostenbeleg'

export const KOSTENBELEGE_SAMMLUNG = 'kostenbelege'
/** Obergrenze der Liste der Admin-Seite; wird sie erreicht, sagt das Ergebnis es. */
export const BELEGE_LISTE_MAX = 1000
/** Obergrenze fuer die Verteilung; darueber wird abgebrochen statt mit einem Teil gerechnet. */
export const BELEGE_ZEITRAUM_MAX = 5000

export interface KostenbelegDocument extends BelegDaten {
  _id: string
  createdAt: string
  updatedAt: string
}

let indexAngelegt = false

function getCol(): Promise<Collection<KostenbelegDocument>> {
  return getCollection<KostenbelegDocument>(KOSTENBELEGE_SAMMLUNG)
}

async function ensureIndexes(col: Collection<KostenbelegDocument>): Promise<void> {
  if (indexAngelegt) return
  await col.createIndex({ von: 1, bis: 1 }, { name: 'von_bis' })
  indexAngelegt = true
}

function ausDokument({ _id, ...rest }: KostenbelegDocument): Kostenbeleg {
  return { id: _id, ...rest }
}

export async function erstelleBeleg(daten: BelegDaten, jetzt: Date = new Date()): Promise<Kostenbeleg> {
  const col = await getCol()
  await ensureIndexes(col)
  const zeit = jetzt.toISOString()
  const doc: KostenbelegDocument = { _id: randomUUID(), ...daten, createdAt: zeit, updatedAt: zeit }
  await col.insertOne(doc)
  return ausDokument(doc)
}

/** Ersetzt die fachlichen Felder eines Belegs; null = es gibt ihn nicht. */
export async function aendereBeleg(id: string, daten: BelegDaten, jetzt: Date = new Date()): Promise<Kostenbeleg | null> {
  const col = await getCol()
  const doc = await col.findOneAndUpdate({ _id: id }, { $set: { ...daten, updatedAt: jetzt.toISOString() } }, { returnDocument: 'after' })
  return doc ? ausDokument(doc) : null
}

/** false = es gab ihn nicht. */
export async function loescheBeleg(id: string): Promise<boolean> {
  const ergebnis = await (await getCol()).deleteOne({ _id: id })
  return ergebnis.deletedCount === 1
}

/** Alle Belege fuer die Admin-Seite, juengster Zeitraum zuerst. */
export async function listeBelege(): Promise<{ belege: Kostenbeleg[]; abgeschnitten: boolean }> {
  const docs = await (await getCol()).find({}).sort({ bis: -1, von: -1, _id: 1 }).limit(BELEGE_LISTE_MAX + 1).toArray()
  return { belege: docs.slice(0, BELEGE_LISTE_MAX).map(ausDokument), abgeschnitten: docs.length > BELEGE_LISTE_MAX }
}

/**
 * Alle Belege, deren Zeitraum die Tage `von` bis `bis` (`JJJJ-MM-TT`, beide
 * eingeschlossen) beruehrt — fuer einen Monat oder ein Jahr. Wirft, wenn es
 * mehr sind als die Obergrenze: Mit einem Teil der Belege waere die Verteilung falsch.
 */
export async function listeBelegeImZeitraum(von: string, bis: string): Promise<Kostenbeleg[]> {
  if (von > bis) throw new Error(`listeBelegeImZeitraum: Zeitraum endet vor seinem Beginn (${von} bis ${bis})`)
  const docs = await (await getCol()).find({ von: { $lte: bis }, bis: { $gte: von } }).sort({ von: 1, _id: 1 }).limit(BELEGE_ZEITRAUM_MAX + 1).toArray()
  if (docs.length > BELEGE_ZEITRAUM_MAX) throw new Error(`Mehr als ${BELEGE_ZEITRAUM_MAX} Belege im Zeitraum ${von} bis ${bis} — die Verteilung wäre unvollständig`)
  return docs.map(ausDokument)
}
