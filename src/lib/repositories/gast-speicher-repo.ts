/**
 * Gast-Vermerke (ADR 0017), eine globale Sammlung.
 *
 * Der Vermerk ist die einzige Erlaubnis, mit der eine Library die Verbindung
 * eines fremden Kontos nutzt. Er liegt absichtlich NICHT in der Library: Deren
 * Felder schreibt der Browser, dort liesse er sich faelschen. Abweichung vom
 * Per-Library-Muster, weil der Gastgeber alle seine Gaeste auf einmal sucht.
 */

import 'server-only'
import type { Collection } from 'mongodb'
import { normalizeEmail } from '@/lib/auth/user-email'
import { brauchtMongoForm, verlangeMongoDb } from '@/lib/db/umsetzung'
import { getCollection } from '@/lib/mongodb-service'

export interface GastVermerk {
  /** Kennung der Library. */
  _id: string
  gastgeberKonto: string
  gastgeberEmail: string
  /** Owner der Library, normalisiert. */
  gast: string
  verbindungId: string
  /** Genau dieser Ordner und nichts darueber. */
  pfad: string
  angelegtAm: Date
  beendetAm?: Date
}

/** Den Ordner hat schon eine andere Gast-Library. */
export class GastOrdnerBelegtFehler extends Error {
  constructor() {
    super('Diesen Ordner nutzt schon eine andere Gast-Library.')
    this.name = 'GastOrdnerBelegtFehler'
  }
}

const doppelt = (error: unknown): boolean => (error as { code?: unknown } | null)?.code === 11000

let index: Promise<unknown> | null = null

async function sammlung(): Promise<Collection<GastVermerk>> {
  verlangeMongoDb('gast_vermerke')
  const col = await getCollection<GastVermerk>('gast_vermerke')
  index ??= col.createIndex({ verbindungId: 1, pfad: 1 }, { unique: true })
    .catch((error: unknown) => { index = null; throw error })
  await index
  return col
}

/** Vermerk zu einer Library. Ohne MongoDB (Desktop-App) gibt es keine Gaeste. */
export async function ladeGastVermerk(libraryId: string): Promise<GastVermerk | null> {
  if (!brauchtMongoForm()) return null
  return (await sammlung()).findOne({ _id: libraryId })
}

/** Wirft `GastOrdnerBelegtFehler`, wenn der Ordner schon vergeben ist, auch bei zwei gleichzeitigen Versuchen. */
export async function legeGastVermerkAn(vermerk: GastVermerk): Promise<void> {
  try {
    await (await sammlung()).insertOne(vermerk)
  } catch (error) {
    if (doppelt(error)) throw new GastOrdnerBelegtFehler()
    throw error
  }
}

export async function listeGastVermerke(gastgeber: string): Promise<GastVermerk[]> {
  if (!brauchtMongoForm()) return []
  return (await sammlung()).find({ gastgeberKonto: normalizeEmail(gastgeber) }).sort({ angelegtAm: -1 }).toArray()
}

/** `false`, wenn es den Vermerk nicht gibt, er einem anderen Gastgeber gehoert oder schon so steht. */
export async function setzeGastEnde(gastgeber: string, libraryId: string, beendet: boolean): Promise<boolean> {
  const vermerke = await sammlung()
  const { matchedCount } = await vermerke.updateOne(
    { _id: libraryId, gastgeberKonto: normalizeEmail(gastgeber), beendetAm: { $exists: !beendet } },
    beendet ? { $set: { beendetAm: new Date() } } : { $unset: { beendetAm: '' } },
  )
  return matchedCount > 0
}

export async function loescheGastVermerk(libraryId: string): Promise<void> {
  if (!brauchtMongoForm()) return
  await (await sammlung()).deleteOne({ _id: libraryId })
}
