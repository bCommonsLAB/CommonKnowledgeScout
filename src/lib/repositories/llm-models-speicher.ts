/**
 * @fileoverview Schnittstelle der Domaene `llm_models` (Welle P1).
 *
 * Zwei Umsetzungen: MongoDB (`llm-models-mongo.ts`, Server) und SQL
 * (`llm-models-sql.ts`, PostgreSQL/PGlite). Welche gilt, waehlt
 * `src/lib/db/umsetzung.ts`; Aufrufer gehen ueber `src/lib/db/llm-models-repo.ts`
 * (oeffentliche Liste) und `llm-models-admin-repo.ts` (Verwaltung).
 *
 * Die Umsetzungen melden Treffer als Zahl oder Wahrheitswert; die Fehlertexte
 * setzen die Fassaden, damit beide Umsetzungen gleich antworten.
 */

import 'server-only'
import type { LlmModel } from '@/lib/db/llm-models-repo'
import type { LlmModelAdmin } from '@/lib/db/llm-models-admin-repo'

/** Felder, die die Verwaltung an einem Eintrag aendert. */
export type LlmModelAenderung = Partial<Pick<LlmModelAdmin, 'name' | 'strengths' | 'isActive' | 'probe'>> &
  Pick<LlmModelAdmin, 'updatedAt' | 'updatedBy'>

export interface LlmModelleSpeicher {
  /** Aktive Eintraege ohne Verwaltungsfelder, nach `order`, dann `modelId`. */
  listeAktive(): Promise<LlmModel[]>
  /** Aktiver Eintrag nach Kennung (`_id`), ohne Verwaltungsfelder. */
  findeAktiv(id: string): Promise<LlmModel | null>
  /** Alle Eintraege mit Verwaltungsfeldern, nach `order`, dann `modelId`. */
  listeAlle(): Promise<LlmModelAdmin[]>
  finde(modelId: string): Promise<LlmModelAdmin | null>
  /** false = es gibt `modelId` (oder `_id`) schon. */
  legeAn(eintrag: LlmModelAdmin): Promise<boolean>
  /** false = `modelId` fehlt. */
  aendere(modelId: string, felder: LlmModelAenderung): Promise<boolean>
  /** Schreibt `order` je `modelId`; liefert die Zahl der gefundenen Eintraege. */
  setzeReihenfolge(positionen: ReadonlyMap<string, number>, aenderung: Pick<LlmModelAdmin, 'updatedAt' | 'updatedBy'>): Promise<number>
  /** false = `modelId` fehlt. */
  loesche(modelId: string): Promise<boolean>
}
