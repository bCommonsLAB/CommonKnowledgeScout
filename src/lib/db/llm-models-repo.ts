/**
 * @fileoverview Oeffentliche Liste der Sprachmodelle (`llm_models`).
 *
 * Fassade der Domaene: Die Daten liegen je nach `KS_DB_MODE` in MongoDB oder
 * PostgreSQL/PGlite (Welle P1, Schnittstelle `repositories/llm-models-speicher.ts`).
 * Verwaltungsfelder (`probe`, `updatedBy`) gibt diese Datei nie heraus — die
 * Liste geht auch an anonyme Besucher (`/api/public/llm-models`).
 *
 * @usedIn
 * - src/app/api/llm-models, src/app/api/public/llm-models
 * - packages/module-story (PerspektiveDialog) ueber @ks/api-client
 */

import 'server-only'
import type { TargetLanguage } from '@/lib/chat/constants'
import { mongoLlmModelle } from '@/lib/repositories/llm-models-mongo'
import { sqlLlmModelle } from '@/lib/repositories/llm-models-sql'
import type { LlmModelleSpeicher } from '@/lib/repositories/llm-models-speicher'
import { waehleUmsetzung, type UmsetzungFuer } from './umsetzung'
import { webLlmModelle } from '@/lib/repositories/llm-models-web'

export { LLM_MODELS_COLLECTION } from '@/lib/repositories/llm-models-mongo'

/**
 * LLM Model Configuration Interface
 */
export interface LlmModel {
  _id: string // Modell-ID (z.B. 'google/gemini-2.5-flash')
  name: string // Anzeigename (z.B. 'Gemini 2.5 Flash')
  provider: string // Provider (z.B. 'google', 'openai', 'anthropic')
  modelId: string // Vollständige Modell-ID für API (z.B. 'google/gemini-2.5-flash')
  supportedLanguages: TargetLanguage[] // Unterstützte Sprachen
  strengths: string // Beschreibung der Stärken
  url?: string // URL zur OpenRouter Detailseite
  isActive: boolean // Ob das Modell aktiviert ist
  order: number // Sortierreihenfolge
  createdAt: string
  updatedAt: string
}

/**
 * Umsetzung nach `KS_DB_MODE` (MongoDB oder SQL). Mit Library gelten fuer eine
 * verbundene Library die Modelle ihrer Web-Instanz (Welle H2).
 */
export function llmModelleSpeicher(fuer?: UmsetzungFuer): Promise<LlmModelleSpeicher> {
  return waehleUmsetzung({ mongodb: mongoLlmModelle, postgres: sqlLlmModelle, webInstanz: webLlmModelle }, fuer)
}

/** Alle aktiven Modelle, sortiert nach `order` (aufsteigend), dann `modelId`; mit Library die fuer sie geltenden. */
export async function getAllLlmModels(fuer?: UmsetzungFuer): Promise<LlmModel[]> {
  try {
    return await (await llmModelleSpeicher(fuer)).listeAktive()
  } catch (error) {
    console.error('[llm-models-repo] Fehler beim Laden der Modelle:', error)
    throw new Error(`Fehler beim Laden der LLM-Modelle: ${error instanceof Error ? error.message : 'Unbekannter Fehler'}`)
  }
}

/** Aktives Modell nach ID (z.B. 'google/gemini-2.5-flash'), sonst null. */
export async function getLlmModelById(id: string, fuer?: UmsetzungFuer): Promise<LlmModel | null> {
  try {
    return await (await llmModelleSpeicher(fuer)).findeAktiv(id)
  } catch (error) {
    console.error(`[llm-models-repo] Fehler beim Laden des Modells ${id}:`, error)
    throw new Error(`Fehler beim Laden des LLM-Modells: ${error instanceof Error ? error.message : 'Unbekannter Fehler'}`)
  }
}

/** Unterstuetzte Sprachen eines Modells; [] wenn es fehlt oder das Laden scheitert (geloggt). */
export async function getSupportedLanguagesForModel(modelId: string): Promise<TargetLanguage[]> {
  try {
    const model = await getLlmModelById(modelId)
    if (!model) {
      return []
    }
    return model.supportedLanguages
  } catch (error) {
    console.error(`[llm-models-repo] Fehler beim Laden der unterstützten Sprachen für ${modelId}:`, error)
    return []
  }
}

/** Standard-Modell: erstes nach Sortierung; null, wenn keins da ist oder das Laden scheitert (geloggt). */
export async function getDefaultLlmModel(): Promise<LlmModel | null> {
  try {
    const models = await getAllLlmModels()
    if (models.length === 0) {
      return null
    }
    return models[0]
  } catch (error) {
    console.error('[llm-models-repo] Fehler beim Laden des Standard-Modells:', error)
    return null
  }
}
