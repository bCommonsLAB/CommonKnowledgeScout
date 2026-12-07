/**
 * @fileoverview Domaene `llm_models` in MongoDB (Server). Schnittstelle in
 * `llm-models-speicher.ts`.
 */

import 'server-only'
import type { Collection } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'
import type { LlmModel } from '@/lib/db/llm-models-repo'
import type { LlmModelAdmin } from '@/lib/db/llm-models-admin-repo'
import type { LlmModelleSpeicher } from './llm-models-speicher'

export const LLM_MODELS_COLLECTION = 'llm_models'

/** Felder der Verwaltungsseite, die nie in die oeffentliche Liste gehen. */
const INTERNE_FELDER = { probe: 0, updatedBy: 0 } as const

let indizesAngelegt = false

async function sammlung(): Promise<Collection<LlmModelAdmin>> {
  return getCollection<LlmModelAdmin>(LLM_MODELS_COLLECTION)
}

/** Indizes beim ersten Lesen der oeffentlichen Liste; ein Fehler dabei haelt das Lesen nicht auf. */
async function stelleIndizesSicher(col: Collection<LlmModelAdmin>): Promise<void> {
  if (indizesAngelegt) return
  try {
    await Promise.all([
      col.createIndex({ isActive: 1, order: 1 }, { name: 'isActive_order_asc' }),
      col.createIndex({ modelId: 1 }, { name: 'modelId_index' }),
      col.createIndex({ supportedLanguages: 1 }, { name: 'supportedLanguages_index' }),
    ])
    indizesAngelegt = true
  } catch (error) {
    console.warn('[llm-models-mongo] Warnung beim Erstellen der Indizes:', error)
  }
}

export function mongoLlmModelle(): LlmModelleSpeicher {
  return {
    async listeAktive() {
      const col = await sammlung()
      await stelleIndizesSicher(col)
      // Zweiter Sortierschluessel modelId: gleiche order ergibt eine feste Reihenfolge.
      return col.find({ isActive: true }).project<LlmModel>(INTERNE_FELDER).sort({ order: 1, modelId: 1 }).toArray()
    },
    async findeAktiv(id) {
      const col = await sammlung()
      await stelleIndizesSicher(col)
      return col.findOne<LlmModel>({ _id: id, isActive: true }, { projection: INTERNE_FELDER })
    },
    async listeAlle() {
      return (await sammlung()).find({}).sort({ order: 1, modelId: 1 }).toArray()
    },
    async finde(modelId) {
      return (await sammlung()).findOne({ modelId })
    },
    async legeAn(eintrag) {
      const ergebnis = await (await sammlung()).updateOne({ modelId: eintrag.modelId }, { $setOnInsert: eintrag }, { upsert: true })
      return ergebnis.upsertedCount === 1
    },
    async aendere(modelId, felder) {
      const ergebnis = await (await sammlung()).updateOne({ modelId }, { $set: felder })
      return ergebnis.matchedCount === 1
    },
    async setzeReihenfolge(positionen, aenderung) {
      const schritte = [...positionen].map(([id, order]) => ({
        updateOne: { filter: { modelId: id }, update: { $set: { order, ...aenderung } } },
      }))
      if (schritte.length === 0) return 0
      return (await (await sammlung()).bulkWrite(schritte, { ordered: true })).matchedCount
    },
    async loesche(modelId) {
      return (await (await sammlung()).deleteOne({ modelId })).deletedCount === 1
    },
  }
}
