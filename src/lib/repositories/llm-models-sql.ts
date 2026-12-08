/**
 * @fileoverview Domaene `llm_models` in PostgreSQL/PGlite (Welle P1).
 * Schnittstelle in `llm-models-speicher.ts`, Tabelle in `src/lib/db/schema/llm-models.ts`.
 *
 * Abweichung von MongoDB, gewollt: `setzeReihenfolge` schreibt in einer
 * Transaktion — fehlt ein Eintrag, bleibt die alte Reihenfolge ganz stehen.
 */

import 'server-only'
import { asc, eq, and } from 'drizzle-orm'
import type { TargetLanguage } from '@/lib/chat/constants'
import type { Datenbank } from '@/lib/db/postgres'
import { llmModels } from '@/lib/db/schema'
import type { LlmModel } from '@/lib/db/llm-models-repo'
import type { LlmModelAdmin } from '@/lib/db/llm-models-admin-repo'
import type { ModellProbe } from '@/types/sprachmodell'
import type { LlmModelleSpeicher } from './llm-models-speicher'

type Zeile = typeof llmModels.$inferSelect

/** Zeile → Eintrag wie aus MongoDB; leere Spalten fehlen im Ergebnis. */
function alsModell(z: Zeile): LlmModel {
  return {
    _id: z.id, name: z.name, provider: z.provider, modelId: z.modelId,
    supportedLanguages: z.supportedLanguages as TargetLanguage[], strengths: z.strengths,
    ...(z.url !== null ? { url: z.url } : {}),
    isActive: z.isActive, order: z.sortOrder, createdAt: z.createdAt, updatedAt: z.updatedAt,
  }
}

function alsAdmin(z: Zeile): LlmModelAdmin {
  return {
    ...alsModell(z),
    ...(z.probe !== null ? { probe: z.probe as ModellProbe } : {}),
    ...(z.updatedBy !== null ? { updatedBy: z.updatedBy } : {}),
  }
}

const REIHENFOLGE = [asc(llmModels.sortOrder), asc(llmModels.modelId)]

export function sqlLlmModelle(db: Datenbank): LlmModelleSpeicher {
  return {
    async listeAktive() {
      const zeilen = await db.select().from(llmModels).where(eq(llmModels.isActive, true)).orderBy(...REIHENFOLGE)
      return zeilen.map(alsModell)
    },
    async findeAktiv(id) {
      const [z] = await db.select().from(llmModels).where(and(eq(llmModels.id, id), eq(llmModels.isActive, true))).limit(1)
      return z ? alsModell(z) : null
    },
    async listeAlle() {
      return (await db.select().from(llmModels).orderBy(...REIHENFOLGE)).map(alsAdmin)
    },
    async finde(modelId) {
      const [z] = await db.select().from(llmModels).where(eq(llmModels.modelId, modelId)).limit(1)
      return z ? alsAdmin(z) : null
    },
    async legeAn(e) {
      const angelegt = await db.insert(llmModels).values({
        id: e._id, modelId: e.modelId, name: e.name, provider: e.provider, supportedLanguages: e.supportedLanguages,
        strengths: e.strengths, url: e.url ?? null, isActive: e.isActive, sortOrder: e.order,
        createdAt: e.createdAt, updatedAt: e.updatedAt, probe: e.probe ?? null, updatedBy: e.updatedBy ?? null,
      }).onConflictDoNothing().returning({ id: llmModels.id })
      return angelegt.length === 1
    },
    async aendere(modelId, felder) {
      const geaendert = await db.update(llmModels).set(felder).where(eq(llmModels.modelId, modelId)).returning({ id: llmModels.id })
      return geaendert.length === 1
    },
    async setzeReihenfolge(positionen, aenderung) {
      if (positionen.size === 0) return 0
      try {
        return await db.transaction(async (tx) => {
          let gefunden = 0
          for (const [modelId, order] of positionen) {
            const z = await tx.update(llmModels).set({ sortOrder: order, ...aenderung }).where(eq(llmModels.modelId, modelId)).returning({ id: llmModels.id })
            gefunden += z.length
          }
          if (gefunden !== positionen.size) throw new UnvollstaendigeReihenfolge(gefunden)
          return gefunden
        })
      } catch (error) {
        if (error instanceof UnvollstaendigeReihenfolge) return error.gefunden
        throw error
      }
    },
    async loesche(modelId) {
      return (await db.delete(llmModels).where(eq(llmModels.modelId, modelId)).returning({ id: llmModels.id })).length === 1
    },
  }
}

/** Bricht die Transaktion ab, wenn ein Eintrag fehlt; traegt die Zahl der gefundenen hinaus. */
class UnvollstaendigeReihenfolge extends Error {
  constructor(readonly gefunden: number) {
    super(`Reihenfolge unvollstaendig (${gefunden})`)
  }
}
