/**
 * Gastgeber und Gast-Vermerke (ADR 0017), zwei globale Sammlungen.
 *
 * Der Vermerk ist die einzige Erlaubnis, mit der eine Library die Verbindung
 * eines fremden Kontos nutzt. Er liegt absichtlich NICHT in der Library: Deren
 * Felder schreibt der Browser, dort liesse er sich faelschen. Abweichung vom
 * Per-Library-Muster, weil der Gastgeber alle seine Gaeste auf einmal sucht.
 */

import 'server-only'
import { randomUUID } from 'crypto'
import type { Collection } from 'mongodb'
import { normalizeEmail } from '@/lib/auth/user-email'
import { brauchtMongoForm, verlangeMongoDb } from '@/lib/db/umsetzung'
import { getCollection } from '@/lib/mongodb-service'

/** Wer Gaeste aufnimmt. `konto` heisst: eine Person mit ihrer eigenen Speicher-Verbindung. */
export interface Gastgeber {
  /** Undurchsichtige Kennung fuer die Oberflaeche. */
  _id: string
  art: 'konto'
  /** Normalisiert, eindeutig. */
  konto: string
  /** Wie an der Speicher-Verbindung gespeichert. */
  kontoEmail: string
  an: boolean
  verbindungId: string
  /** Ordner auf der Verbindung, in dem die Gast-Libraries liegen, z. B. `/Gäste`. */
  ordner: string
  updatedAt: Date
}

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

let indizes: Promise<unknown> | null = null

async function sammlungen(): Promise<{ gastgeber: Collection<Gastgeber>; vermerke: Collection<GastVermerk> }> {
  verlangeMongoDb('gast_vermerke')
  const [gastgeber, vermerke] = await Promise.all([getCollection<Gastgeber>('speicher_gastgeber'), getCollection<GastVermerk>('gast_vermerke')])
  indizes ??= Promise.all([
    gastgeber.createIndex({ konto: 1 }, { unique: true }),
    vermerke.createIndex({ verbindungId: 1, pfad: 1 }, { unique: true }),
  ]).catch((error: unknown) => { indizes = null; throw error })
  await indizes
  return { gastgeber, vermerke }
}

export async function ladeGastgeber(email: string): Promise<Gastgeber | null> {
  return (await sammlungen()).gastgeber.findOne({ konto: normalizeEmail(email) })
}

export async function ladeGastgeberListe(konten: string[]): Promise<Gastgeber[]> {
  if (konten.length === 0) return []
  return (await sammlungen()).gastgeber.find({ konto: { $in: konten.map(normalizeEmail) }, an: true }).toArray()
}

export async function speichereGastgeber(email: string, stand: Pick<Gastgeber, 'an' | 'verbindungId' | 'ordner'>): Promise<void> {
  const { gastgeber } = await sammlungen()
  const konto = normalizeEmail(email)
  const setze = () => gastgeber.updateOne(
    { konto },
    { $set: { ...stand, art: 'konto', kontoEmail: email.trim(), updatedAt: new Date() }, $setOnInsert: { _id: randomUUID() } },
    { upsert: true },
  )
  try {
    await setze()
  } catch (error) {
    if (!doppelt(error)) throw error
    await setze()
  }
}

/** Vermerk zu einer Library. Ohne MongoDB (Desktop-App) gibt es keine Gaeste. */
export async function ladeGastVermerk(libraryId: string): Promise<GastVermerk | null> {
  if (!brauchtMongoForm()) return null
  return (await sammlungen()).vermerke.findOne({ _id: libraryId })
}

/** Wirft `GastOrdnerBelegtFehler`, wenn der Ordner schon vergeben ist, auch bei zwei gleichzeitigen Versuchen. */
export async function legeGastVermerkAn(vermerk: GastVermerk): Promise<void> {
  try {
    await (await sammlungen()).vermerke.insertOne(vermerk)
  } catch (error) {
    if (doppelt(error)) throw new GastOrdnerBelegtFehler()
    throw error
  }
}

export async function listeGastVermerke(gastgeber: string): Promise<GastVermerk[]> {
  if (!brauchtMongoForm()) return []
  return (await sammlungen()).vermerke.find({ gastgeberKonto: normalizeEmail(gastgeber) }).sort({ angelegtAm: -1 }).toArray()
}

/** `false`, wenn es den Vermerk nicht gibt, er einem anderen Gastgeber gehoert oder schon so steht. */
export async function setzeGastEnde(gastgeber: string, libraryId: string, beendet: boolean): Promise<boolean> {
  const { vermerke } = await sammlungen()
  const { matchedCount } = await vermerke.updateOne(
    { _id: libraryId, gastgeberKonto: normalizeEmail(gastgeber), beendetAm: { $exists: !beendet } },
    beendet ? { $set: { beendetAm: new Date() } } : { $unset: { beendetAm: '' } },
  )
  return matchedCount > 0
}

export async function loescheGastVermerk(libraryId: string): Promise<void> {
  if (!brauchtMongoForm()) return
  await (await sammlungen()).vermerke.deleteOne({ _id: libraryId })
}
