/**
 * Wer darf bei wem Gast sein, und in welchem Ordner (ADR 0017)? Ein Satz je
 * Gastgeber und Person. Ohne Satz kein Angebot. Abweichung vom Per-Library-
 * Muster: Gast und Gastgeber suchen ueber alle Libraries hinweg.
 */

import 'server-only'
import { randomUUID } from 'crypto'
import type { Collection } from 'mongodb'
import { normalizeEmail } from '@/lib/auth/user-email'
import { brauchtMongoForm, verlangeMongoDb } from '@/lib/db/umsetzung'
import { getCollection } from '@/lib/mongodb-service'

export interface GastPlatz {
  /** Undurchsichtige Kennung, auch fuer das Angebot an den Gast. */
  _id: string
  /** Eine Person mit ihrer eigenen Speicher-Verbindung. */
  art: 'konto'
  gastgeberKonto: string
  /** Wie an der Speicher-Verbindung gespeichert. */
  gastgeberEmail: string
  gast: string
  verbindungId: string
  /** Ordner auf der Verbindung, z. B. `/Schulung/Anna`; die Libraries liegen darin. */
  ordner: string
  updatedAt: Date
}

let index: Promise<unknown> | null = null

async function sammlung(): Promise<Collection<GastPlatz>> {
  verlangeMongoDb('gast_plaetze')
  const col = await getCollection<GastPlatz>('gast_plaetze')
  index ??= col.createIndex({ gastgeberKonto: 1, gast: 1 }, { unique: true })
    .catch((error: unknown) => { index = null; throw error })
  await index
  return col
}

/** Ohne MongoDB (Desktop-App) gibt es keine Gaeste. */
export async function listeGastPlaetze(gastgeber: string): Promise<GastPlatz[]> {
  if (!brauchtMongoForm()) return []
  return (await sammlung()).find({ gastgeberKonto: normalizeEmail(gastgeber) }).toArray()
}

export async function plaetzeFuerGast(gast: string, gastgeberKonten: string[]): Promise<GastPlatz[]> {
  if (gastgeberKonten.length === 0 || !brauchtMongoForm()) return []
  return (await sammlung()).find({ gast: normalizeEmail(gast), gastgeberKonto: { $in: gastgeberKonten.map(normalizeEmail) } }).toArray()
}

export async function setzeGastPlatz(gastgeber: string, gast: string, ort: Pick<GastPlatz, 'verbindungId' | 'ordner'>): Promise<void> {
  const col = await sammlung()
  const setze = () => col.updateOne(
    { gastgeberKonto: normalizeEmail(gastgeber), gast: normalizeEmail(gast) },
    { $set: { ...ort, art: 'konto', gastgeberEmail: gastgeber.trim(), updatedAt: new Date() }, $setOnInsert: { _id: randomUUID() } },
    { upsert: true },
  )
  try {
    await setze()
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code !== 11000) throw error
    await setze()
  }
}

/** `false`, wenn es den Platz bei diesem Gastgeber nicht gibt. */
export async function loescheGastPlatz(gastgeber: string, id: string): Promise<boolean> {
  return (await (await sammlung()).deleteOne({ _id: id, gastgeberKonto: normalizeEmail(gastgeber) })).deletedCount > 0
}
