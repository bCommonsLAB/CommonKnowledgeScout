/**
 * @fileoverview Spuren einer Quelle in Sammlungen, die es nur in MongoDB gibt:
 * `doc_relations__<lib>`, `overlap_reports`, `wizard_submissions`,
 * `aktions_protokoll`. Zaehlen und entfernen, nur fuer das bewusste Loeschen
 * (`src/lib/quelle-loeschen/`, shadow-twin-contracts §10).
 *
 * Jeder Filter beginnt mit der libraryId; Quellen nur ueber ihre Kennung.
 *
 * @module repositories
 */
import 'server-only'
import type { Document, Filter } from 'mongodb'
import { verlangeMongoDb } from '@/lib/db/umsetzung'
import { getCollection } from '@/lib/mongodb-service'
import { parseMongoShadowTwinId } from '@/lib/shadow-twin/mongo-shadow-twin-id'
import { getDocRelationsCollectionName } from './doc-relations-repo'
import { getSubmissionsCollection } from './wizard-submissions-store'

export interface SpurAblage {
  anzahl(): Promise<number>
  entferne(): Promise<number>
}

async function sammlung(name: string) {
  verlangeMongoDb(name)
  return getCollection<Document>(name)
}

function loeschbar(name: string, filter: Filter<Document>): SpurAblage {
  return {
    anzahl: async () => (await sammlung(name)).countDocuments(filter),
    entferne: async () => (await (await sammlung(name)).deleteMany(filter)).deletedCount,
  }
}

/** Beziehungen von und zu den Quellen, samt Begruendung. */
export function beziehungenZuQuellen(libraryId: string, sourceIds: string[]): SpurAblage {
  return loeschbar(getDocRelationsCollectionName(libraryId), {
    libraryId, $or: [{ sourceFileId: { $in: sourceIds } }, { targetFileId: { $in: sourceIds } }],
  })
}

/** Auswertungen, deren Lauf an einer Quelle vermerkt ist (`korrektur_stand`, `hebel_stand`). */
export function berichteMitStand(libraryId: string, staende: Date[]): SpurAblage & { andere(): Promise<number> } {
  return {
    ...loeschbar('overlap_reports', { libraryId, createdAt: { $in: staende } }),
    /** Uebrige Auswertungen der Library: Ob sie die Quelle nennen, steht nirgends. */
    andere: async () => (await sammlung('overlap_reports')).countDocuments({ libraryId, createdAt: { $nin: staende } }),
  }
}

/**
 * Protokoll-Eintraege mit Ergebnis oder Fehlertext. Entfernt werden nur diese
 * beiden Felder; wer wann was warum getan hat, bleibt.
 */
export function protokollTexteZuQuellen(libraryId: string, sourceIds: string[]): SpurAblage {
  const an = { $in: sourceIds }
  const filter: Filter<Document> = {
    libraryId,
    $and: [
      { $or: [{ sourceId: an }, { 'ereignisse.sourceId': an }, { 'ereignisse.vorherigeSourceId': an }] },
      { $or: [{ ergebnis: { $exists: true } }, { fehler: { $exists: true } }] },
    ],
  }
  return {
    anzahl: async () => (await sammlung('aktions_protokoll')).countDocuments(filter),
    entferne: async () => (await (await sammlung('aktions_protokoll')).updateMany(filter, { $unset: { ergebnis: '', fehler: '' } })).modifiedCount,
  }
}

export interface ErfassungZurQuelle {
  id: string
  /** Hochgeladene Originale im Eingangskorb, die keine andere Erfassung nutzt. */
  dateien: string[]
}

const VERMERK = 'Veroeffentlicht: '

/** Quelle, als die eine Erfassung veroeffentlicht wurde (`promote-actions.ts`), auch als Twin einer Quelle. */
function veroeffentlichtAls(note: unknown): string | null {
  if (typeof note !== 'string' || !note.startsWith(VERMERK)) return null
  const id = note.slice(VERMERK.length)
  return parseMongoShadowTwinId(id)?.sourceId ?? id
}

/**
 * Veroeffentlichte Erfassungen, aus denen die Quellen entstanden sind.
 * `nurDemNamenNach`: Erfassungen mit einem Original gleichen Namens, ohne
 * Vermerk — nicht sicher zuzuordnen, deshalb nur eine Zahl.
 */
export async function erfassungenZuQuellen(libraryId: string, sourceIds: readonly string[], namen: ReadonlySet<string>): Promise<{ sicher: ErfassungZurQuelle[]; nurDemNamenNach: number }> {
  verlangeMongoDb('wizard_submissions')
  const alle = await (await getSubmissionsCollection())
    .find({ libraryId }, { projection: { 'events.note': 1, 'binaryRefs.itemId': 1, 'binaryRefs.fileName': 1 } }).toArray()
  const quellen = new Set(sourceIds)
  const gehoert = (e: (typeof alle)[number]) => (e.events ?? []).some((v) => quellen.has(veroeffentlichtAls(v.note) ?? ''))
  const dateien = (e: (typeof alle)[number]) => (e.binaryRefs ?? []).flatMap((r) => (r.itemId ? [r.itemId] : []))
  const sicher = alle.filter(gehoert)
  const rest = alle.filter((e) => !gehoert(e))
  const nochGenutzt = new Set(rest.flatMap(dateien))
  return {
    sicher: sicher.map((e) => ({ id: e._id.toHexString(), dateien: [...new Set(dateien(e))].filter((d) => !nochGenutzt.has(d)) })),
    nurDemNamenNach: rest.filter((e) => (e.binaryRefs ?? []).some((r) => namen.has(r.fileName))).length,
  }
}

export async function entferneErfassungen(libraryId: string, ids: string[]): Promise<number> {
  const { ObjectId } = await import('mongodb')
  return (await (await getSubmissionsCollection()).deleteMany({ libraryId, _id: { $in: ids.map((id) => new ObjectId(id)) } })).deletedCount
}
