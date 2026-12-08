/**
 * @fileoverview Schreibzugriff auf die globale Modell-Liste (`llm_models`).
 *
 * @description
 * Nur fuer die Admin-Routen unter `/api/admin/llm-models/**`. Liest auch
 * inaktive Eintraege und die Verwaltungsfelder (`probe`, `updatedBy`), die
 * `llm-models-repo.ts` fuer die oeffentliche Liste ausblendet.
 *
 * Schluessel ist das Feld `modelId`, nicht `_id`: von Hand angelegte
 * Eintraege tragen eine ObjectId als `_id` (Befund 20.11.2026, Gemini 3.1 Pro).
 *
 * Fassade wie `llm-models-repo.ts`: MongoDB oder SQL nach `KS_DB_MODE` (Welle P1).
 *
 * @module chat
 */

import 'server-only'
import type { ModellProbe, SprachmodellAenderung } from '@/types/sprachmodell'
import { llmModelleSpeicher, type LlmModel } from './llm-models-repo'

export interface LlmModelAdmin extends LlmModel {
  probe?: ModellProbe
  /** E-Mail der letzten Aenderung (nur intern sichtbar). */
  updatedBy?: string
}

/** Alle Eintraege, aktive und abgeschaltete, in fester Reihenfolge. */
export async function listeAlleModelle(): Promise<LlmModelAdmin[]> {
  return (await llmModelleSpeicher()).listeAlle()
}

export async function findeModell(modelId: string): Promise<LlmModelAdmin | null> {
  return (await llmModelleSpeicher()).finde(modelId)
}

/** Legt einen Eintrag an; wirft, wenn es ihn schon gibt. */
export async function legeModellAn(eintrag: LlmModelAdmin): Promise<void> {
  if (!(await (await llmModelleSpeicher()).legeAn(eintrag))) throw new Error(`"${eintrag.modelId}" steht schon in der Liste`)
}

/** Aendert Name, Staerken oder Schalter; wirft, wenn der Eintrag fehlt. */
export async function aendereModell(modelId: string, felder: SprachmodellAenderung, von: string): Promise<void> {
  const gefunden = await (await llmModelleSpeicher()).aendere(modelId, { ...felder, updatedAt: new Date().toISOString(), updatedBy: von })
  if (!gefunden) throw new Error(`"${modelId}" steht nicht in der Liste`)
}

/** Schreibt die neuen Positionen in einem Zug. */
export async function setzeReihenfolge(positionen: ReadonlyMap<string, number>, von: string): Promise<void> {
  if (positionen.size === 0) return
  const gefunden = await (await llmModelleSpeicher()).setzeReihenfolge(positionen, { updatedAt: new Date().toISOString(), updatedBy: von })
  if (gefunden !== positionen.size) {
    throw new Error(`Reihenfolge nur teilweise gespeichert (${gefunden}/${positionen.size})`)
  }
}

export async function speichereProbe(modelId: string, probe: ModellProbe, von: string): Promise<void> {
  const gefunden = await (await llmModelleSpeicher()).aendere(modelId, { probe, updatedAt: new Date().toISOString(), updatedBy: von })
  if (!gefunden) throw new Error(`"${modelId}" steht nicht in der Liste`)
}

/** Entfernt einen Eintrag; wirft, wenn er fehlt. */
export async function loescheModell(modelId: string): Promise<void> {
  if (!(await (await llmModelleSpeicher()).loesche(modelId))) throw new Error(`"${modelId}" steht nicht in der Liste`)
}
