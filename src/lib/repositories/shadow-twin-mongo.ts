/**
 * @fileoverview Twin-Index in MongoDB (Welle P5): eine Sammlung je Library,
 * `shadow_twins__<libraryId>`. Schnittstelle in `shadow-twin-speicher.ts`.
 *
 * Die Abfragen sind unveraendert aus `shadow-twin-repo.ts` hierher gezogen;
 * die Fassade prueft Eingaben und bildet Ergebnisse, hier wird nur gespeichert.
 */

import 'server-only'
import type { Collection } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'
import type { KorrekturRohZeile, ShadowTwinDocument } from './shadow-twin-repo'
import { buildArtifactPath, type ShadowTwinSpeicher } from './shadow-twin-speicher'

const collectionCache = new Map<string, Collection<ShadowTwinDocument>>()
const indexCache = new Set<string>()

export function getShadowTwinCollectionName(libraryId: string): string {
  return `shadow_twins__${libraryId}`
}

export async function getShadowTwinCollection(libraryId: string): Promise<Collection<ShadowTwinDocument>> {
  const name = getShadowTwinCollectionName(libraryId)
  const cached = collectionCache.get(name)
  if (cached) return cached
  const col = await getCollection<ShadowTwinDocument>(name)
  collectionCache.set(name, col)
  return col
}

export async function ensureShadowTwinIndexes(libraryId: string): Promise<void> {
  const name = getShadowTwinCollectionName(libraryId)
  if (indexCache.has(name)) return
  const col = await getShadowTwinCollection(libraryId)
  await col.createIndex({ libraryId: 1, parentId: 1 })
  await col.createIndex({ libraryId: 1, sourceId: 1 }, { unique: true })
  // Welle E: Rueckwaertsabfrage „Sammeldateien mit dieser Quelle" ohne Scan.
  await col.createIndex({ libraryId: 1, compositeSources: 1 })
  // Wunschliste 8, W8-1/W8-2: Suche nach Inhalt bzw. Name ueber Library-Grenzen (quelle_suchen).
  await col.createIndex({ libraryId: 1, sourceContentHash: 1 })
  await col.createIndex({ libraryId: 1, sourceName: 1 })
  indexCache.add(name)
}

const NEUER_SPIEGEL = { enabled: false, shadowTwinFolderId: null, lastSyncedAt: null }

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Pipeline der Korrektur-Abfrage: nur Frontmatter, Transformationen per `$objectToArray` flachgelegt. */
function korrekturPipeline(libraryId: string) {
  return [
    { $match: { libraryId } },
    {
      $project: {
        _id: 0, sourceId: 1, sourceName: 1, parentId: 1,
        transkript: '$artifacts.transcript.frontmatter',
        transformationen: {
          $map: {
            input: { $objectToArray: { $ifNull: ['$artifacts.transformation', {}] } },
            as: 'tpl',
            in: {
              template: '$$tpl.k',
              sprachen: { $map: { input: { $objectToArray: '$$tpl.v' }, as: 'lang', in: { sprache: '$$lang.k', frontmatter: '$$lang.v.frontmatter' } } },
            },
          },
        },
      },
    },
    {
      // Nach der Projektion greift der Array-Match auf beide Ebenen.
      $match: {
        $or: [
          { 'transkript.korrektur_auftrag': { $type: 'string' } },
          { 'transformationen.sprachen.frontmatter.korrektur_auftrag': { $type: 'string' } },
        ],
      },
    },
  ]
}

export function mongoShadowTwins(): ShadowTwinSpeicher {
  return {
    async lies(libraryId, sourceId) {
      return (await getShadowTwinCollection(libraryId)).findOne({ libraryId, sourceId })
    },
    async liesViele(libraryId, sourceIds) {
      return (await getShadowTwinCollection(libraryId)).find({ libraryId, sourceId: { $in: sourceIds } }).toArray()
    },
    async liesAlle(libraryId) {
      return (await getShadowTwinCollection(libraryId)).find({ libraryId }).toArray()
    },
    async liesMitTransformationen(libraryId) {
      return (await getShadowTwinCollection(libraryId)).find({ libraryId, [`artifacts.transformation`]: { $exists: true } }).toArray()
    },
    async liesArtefaktMarkdown(libraryId, sourceId, key) {
      const path = buildArtifactPath(key)
      const col = await getShadowTwinCollection(libraryId)
      const existing = await col.findOne({ libraryId, sourceId }, { projection: { [`${path}.markdown`]: 1, _id: 0 } })
      const stored = path.split('.').reduce<unknown>(
        (node, k) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[k] : undefined),
        existing,
      ) as { markdown?: unknown } | undefined
      return stored?.markdown
    },
    async schreibeArtefakt({ libraryId, sourceId, kopf, key, record, binaryFragments, jetzt }) {
      await ensureShadowTwinIndexes(libraryId)
      const col = await getShadowTwinCollection(libraryId)
      const update: Record<string, unknown> = {
        $set: {
          libraryId, userEmail: kopf.userEmail, sourceId, sourceName: kopf.sourceName, parentId: kopf.parentId,
          updatedAt: jetzt, [buildArtifactPath(key)]: record,
          ...(Array.isArray(binaryFragments) && binaryFragments.length > 0 ? { binaryFragments } : {}),
        },
        $setOnInsert: { createdAt: jetzt, filesystemSync: { ...NEUER_SPIEGEL } },
      }
      await col.updateOne({ libraryId, sourceId }, update, { upsert: true })
    },
    async aendereArtefaktText({ libraryId, sourceId, key, markdown, frontmatter, jetzt }) {
      const path = buildArtifactPath(key)
      await (await getShadowTwinCollection(libraryId)).updateOne(
        { libraryId, sourceId },
        { $set: { [`${path}.markdown`]: markdown, [`${path}.frontmatter`]: frontmatter, [`${path}.updatedAt`]: jetzt, updatedAt: jetzt } },
      )
    },
    async entferneArtefakt(libraryId, sourceId, key, jetzt) {
      const path = buildArtifactPath(key)
      // Der $exists-Filter haelt die Rueckgabe ehrlich — sonst meldete das $set
      // jeden Aufruf als "geloescht", auch wenn das Artefakt gar nicht da war.
      const result = await (await getShadowTwinCollection(libraryId)).updateOne(
        { libraryId, sourceId, [path]: { $exists: true } },
        { $unset: { [path]: '' }, $set: { updatedAt: jetzt } },
      )
      return result.matchedCount > 0
    },
    async entferneArtefakte(libraryId, sourceId, keys, jetzt) {
      const unsetPaths = Object.fromEntries(keys.map((k) => [buildArtifactPath(k), ''] as const))
      await (await getShadowTwinCollection(libraryId)).updateOne({ libraryId, sourceId }, { $unset: unsetPaths, $set: { updatedAt: jetzt } })
    },
    async loesche(libraryId, sourceId) {
      await (await getShadowTwinCollection(libraryId)).deleteOne({ libraryId, sourceId })
    },
    async setzeQuellkennung(libraryId, sourceId, quellkennung, jetzt) {
      await ensureShadowTwinIndexes(libraryId)
      const result = await (await getShadowTwinCollection(libraryId)).updateOne({ libraryId, sourceId }, { $set: { ...quellkennung, updatedAt: jetzt } })
      return result.matchedCount > 0
    },
    async ersetzeFragment(libraryId, sourceId, fragment, jetzt) {
      const col = await getShadowTwinCollection(libraryId)
      // Schritt 1: vorhandenes Fragment mit gleichem Namen entfernen; Schritt 2: anhaengen.
      await col.updateOne({ libraryId, sourceId }, { $pull: { binaryFragments: { name: fragment.name } } })
      await col.updateOne(
        { libraryId, sourceId },
        {
          $push: { binaryFragments: fragment as unknown as Record<string, unknown> },
          $set: { updatedAt: jetzt },
          $setOnInsert: { libraryId, sourceId, createdAt: jetzt, artifacts: {}, filesystemSync: { ...NEUER_SPIEGEL } },
        },
        { upsert: true },
      )
    },
    async findeFragment(libraryId, { name, hash }) {
      const muster = (wert: string) => new RegExp(`^${escapeRegex(wert)}$`, 'i')
      const col = await getShadowTwinCollection(libraryId)
      // Alle binaryFragments der Library "auspacken"; erster Treffer gewinnt.
      const doc = await col.aggregate<{ fragment: Record<string, unknown> }>([
        { $match: { libraryId, binaryFragments: { $exists: true, $ne: [] } } },
        { $unwind: '$binaryFragments' },
        { $project: { fragment: '$binaryFragments', _id: 0 } },
        {
          $match: {
            $or: [
              { 'fragment.name': muster(name) },
              { 'fragment.originalName': muster(name) },
              ...(hash ? [{ 'fragment.hash': muster(hash) }] : []),
            ],
          },
        },
        { $limit: 1 },
      ]).next()
      return doc ? doc.fragment : null
    },
    async korrekturKandidaten(libraryId) {
      return (await getShadowTwinCollection(libraryId)).aggregate<KorrekturRohZeile>(korrekturPipeline(libraryId)).toArray()
    },
  }
}
