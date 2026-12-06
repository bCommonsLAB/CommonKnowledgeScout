/**
 * @fileoverview Optionen fuer den Prompt der Themenuebersicht — an EINER Stelle.
 *
 * Befund 04.12.2026: Der Orchestrator baute die Optionen zweimal, einmal fuer
 * den ersten Lauf und einmal fuer den Wiederholungslauf mit gekuerzten Quellen
 * (Prompt groesser als das Kontextfenster des Modells). Der zweiten Stelle
 * fehlte `uiLocale`. Bei Sprache 'global' loeste der Prompt die Sprache dann
 * ohne Oberflaeche auf — also Deutsch —, waehrend der Cache-Schluessel mit der
 * Sprache der Oberflaeche gerechnet war: Eine deutsche Gliederung lag unter dem
 * Schluessel fuer Englisch. Betroffen war jedes Modell, dessen Kontextfenster
 * fuer die Quellen der Library zu klein ist.
 */

import type { NormalizedChatConfig } from '@/lib/chat/config'
import type { FacetWert } from '@/lib/chat/facet-werte'
import type { buildTOCMessages } from './prompt'

/** Was der Orchestrator-Lauf fuer die Themenuebersicht beisteuert. */
export interface TocPromptLauf {
  chatConfig?: NormalizedChatConfig
  facetsSelected?: Record<string, unknown>
  facetDefs?: Array<{ metaKey: string; label?: string; type: string; werte?: FacetWert[] }>
  uiLocale?: string
}

export type TocPromptOptionen = NonNullable<Parameters<typeof buildTOCMessages>[2]>

export function tocPromptOptionen(run: TocPromptLauf, antwortregeln: string | undefined): TocPromptOptionen {
  return {
    targetLanguage: run.chatConfig?.targetLanguage,
    character: run.chatConfig?.character,
    accessPerspective: run.chatConfig?.accessPerspective,
    socialContext: run.chatConfig?.socialContext,
    genderInclusive: run.chatConfig?.genderInclusive,
    antwortregeln,
    filters: run.facetsSelected,
    facetDefs: run.facetDefs,
    uiLocale: run.uiLocale,
  }
}
