/**
 * Welcher Gast hat bei welchem Gastgeber welchen Ordner (ADR 0017)? Ein Satz je
 * Gastgeber und Person; zwei Personen koennen nie denselben Ordner haben, auch
 * nicht in anderer Schreibweise. Dafuer sorgen die eindeutigen Indizes.
 */

import 'server-only'
import type { Collection } from 'mongodb'
import { normalizeEmail } from '@/lib/auth/user-email'
import { verlangeMongoDb } from '@/lib/db/umsetzung'
import { getCollection } from '@/lib/mongodb-service'

export interface GastOrdner {
  gastgeberKonto: string
  gast: string
  /** EIN Ordnername unter dem Gaeste-Ordner des Gastgebers. */
  ordner: string
  /** Zum Vergleichen: ohne Gross/Klein, Umlaute einheitlich. */
  schluessel: string
}

/** Den Ordner hat schon eine andere Person. */
export class PersonOrdnerBelegtFehler extends Error {
  constructor() {
    super('Diesen Ordner hat schon eine andere Person.')
    this.name = 'PersonOrdnerBelegtFehler'
  }
}

export const ordnerSchluessel = (name: string): string => name.normalize('NFC').toLowerCase()

let indizes: Promise<unknown> | null = null

async function sammlung(): Promise<Collection<GastOrdner>> {
  verlangeMongoDb('gast_ordner')
  const col = await getCollection<GastOrdner>('gast_ordner')
  indizes ??= Promise.all([
    col.createIndex({ gastgeberKonto: 1, gast: 1 }, { unique: true }),
    col.createIndex({ gastgeberKonto: 1, schluessel: 1 }, { unique: true }),
  ]).catch((error: unknown) => { indizes = null; throw error })
  await indizes
  return col
}

export async function listeGastOrdner(gastgeber: string): Promise<GastOrdner[]> {
  return (await sammlung()).find({ gastgeberKonto: normalizeEmail(gastgeber) }).toArray()
}

/** Setzt den Ordner einer Person; wirft `PersonOrdnerBelegtFehler`, wenn ihn eine andere hat. */
export async function setzeGastOrdner(gastgeber: string, gast: string, ordner: string): Promise<void> {
  const col = await sammlung()
  const wer = { gastgeberKonto: normalizeEmail(gastgeber), gast: normalizeEmail(gast) }
  const schluessel = ordnerSchluessel(ordner)
  try {
    const { matchedCount } = await col.updateOne(wer, { $set: { ordner, schluessel } })
    if (matchedCount === 0) await col.insertOne({ ...wer, ordner, schluessel })
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === 11000) throw new PersonOrdnerBelegtFehler()
    throw error
  }
}
