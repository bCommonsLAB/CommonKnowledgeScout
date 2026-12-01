/**
 * Prompt-Info als Rekonstruktion (Owner 01.12.2026, Transparenz): Wie eine
 * Frage an das Sprachmodell FORMULIERT ist — fuer Menschen, die nicht wissen,
 * wie die Anwendung arbeitet. Nachgebaut aus den Einstellungen, die an der
 * Antwort gespeichert sind (`cacheParams`), mit den Bausteinen des echten
 * Prompt-Baus.
 *
 * Bewusst KURZ (Owner 01.12.2026, nach dem ersten Blick auf das Fenster): nur,
 * was die Antwort inhaltlich praegt —
 *   1. die Anweisung an das Modell (Sprache, Sprachstil, Perspektive und die
 *      Antwortregeln der Library),
 *   2. die Frage,
 *   3. der Hinweis, dass hier die Quellen folgen,
 *   4. die Vorgabe zur Laenge (nur ohne Antwortregeln — mit Regeln wird sie
 *      nicht gesendet, die Regeln sind dann die einzige Formatvorgabe),
 *   5. der Hinweis, dass technische Vorgaben folgen.
 * Zitierweise, Ausgabeformat, Beispiel, frueheres Gespraech und die
 * Dokument-Beschreibungen sind Technik der Anwendung und stehen NICHT da.
 *
 * Kein Beleg des damals Gesendeten: Der gespeicherte Prompt wird nicht
 * gelesen. Darum gibt es die Info fuer jede Antwort, auch aus dem
 * Antwort-Cache, und nie wird ein fremdes Gespraech sichtbar.
 */

import type { CacheParams } from '@/types/query-log'
import { buildChatMessages, styleInstruction, type PromptFacetDef } from '@/lib/chat/common/prompt'
import { ANSWER_LENGTH_DEFAULT } from '@/lib/chat/constants'

export type PromptTeil =
  /** Wortlaut eines Stuecks der Anfrage. */
  | { art: 'text'; text: string }
  /** Hier stehen die Quellen im Wortlaut. */
  | { art: 'quellen' }
  /** Hier stehen technische Vorgaben (Zitierweise, Ausgabeformat). */
  | { art: 'technik' }

export function rekonstruierePrompt(
  p: Pick<CacheParams, 'question' | 'answerLength' | 'targetLanguage' | 'character' | 'accessPerspective' | 'socialContext' | 'genderInclusive' | 'facetsSelected' | 'antwortregeln'>,
  facetDefs: PromptFacetDef[],
  uiLocale?: string,
): PromptTeil[] {
  const laenge = p.answerLength ?? ANSWER_LENGTH_DEFAULT
  // Die Anweisung kommt aus dem echten Prompt-Bau: dieselbe System-Message wie beim Senden.
  const system = buildChatMessages(p.question, [], laenge, {
    targetLanguage: p.targetLanguage,
    character: p.character,
    accessPerspective: p.accessPerspective,
    socialContext: p.socialContext,
    genderInclusive: p.genderInclusive,
    antwortregeln: p.antwortregeln,
    filters: p.facetsSelected,
    facetDefs,
    uiLocale,
  }).find((n) => n.role === 'system')
  if (!system || system.content.trim() === '') throw new Error('Prompt-Rekonstruktion: Der Prompt-Bau liefert keine System-Message')
  const mitRegeln = Boolean(p.antwortregeln?.trim())
  return [
    { art: 'text', text: system.content.trim() },
    { art: 'text', text: `Question:\n${p.question}` },
    { art: 'quellen' },
    // Mit Antwortregeln wird die Laengenvorgabe nicht gesendet (`ANTWORTREGELN_VORRANG`) — dann steht sie nicht da.
    ...(mitRegeln ? [] : [{ art: 'text', text: `Requirements:\n${styleInstruction(laenge)}` } as PromptTeil]),
    { art: 'technik' },
  ]
}
