/**
 * Prompt-Info als Rekonstruktion (Owner 02.12.2026, Transparenz): Wie die
 * Anfrage an das Sprachmodell AUFGEBAUT ist — nachgebaut aus den
 * Einstellungen, die an der Antwort gespeichert sind (`cacheParams`: Frage,
 * Sprache, Laenge, Perspektive, Filter, der damals gueltige Regeltext), mit
 * demselben Prompt-Bau wie beim Senden (`buildChatMessages`).
 *
 * Es ist eine konzeptionelle Information, KEIN Beleg des damals Gesendeten:
 * Der gespeicherte Text wird nicht gelesen. Was am einzelnen Lauf haengt, ist
 * an seiner Stelle nur BENANNT, nie ausgeschrieben — das fruehere Gespraech
 * der Sitzung, die Quellen im Wortlaut und die Kurzbeschreibungen der
 * Dokumente. Darum kann nie ein fremdes Gespraech sichtbar werden, und die
 * Info gibt es fuer jede Antwort, auch aus dem Antwort-Cache.
 */

import type { CacheParams } from '@/types/query-log'
import { buildChatMessages, type PromptFacetDef } from '@/lib/chat/common/prompt'
import { ANSWER_LENGTH_DEFAULT } from '@/lib/chat/constants'

export type PromptTeil =
  /** Wortlaut eines Stuecks der Anfrage. */
  | { art: 'text'; rolle: 'system' | 'user'; text: string }
  /** Hier steht, falls es eines gab, das fruehere Gespraech der Sitzung. */
  | { art: 'verlauf' }
  /** Hier stehen die Quellen im Wortlaut. */
  | { art: 'quellen' }
  /** Hier steht je Dokument eine Kurzbeschreibung. */
  | { art: 'beschreibungen' }

const QUELLEN = '\nSources:\n'
const VORGABEN = '\nRequirements:\n'
const BESCHREIBUNGEN = '\n- Available descriptions: '

/**
 * Schneidet `text` hinter dem ersten `marke` ab `ab`; `null`, wenn sie fehlt. Gesucht wird der Reihe
 * nach hinter der Frage — Frage und Regeltext stammen von Menschen und koennen dieselben Worte tragen.
 */
function schnitt(text: string, marke: string, ab: number): { bis: number } | null {
  const i = text.indexOf(marke, ab)
  return i < 0 ? null : { bis: i + marke.length }
}

/**
 * Die Anfrage in Teilen. Wirft, wenn der Prompt-Bau die erwarteten Marken
 * nicht (mehr) traegt — dann passt diese Datei nicht zur Vorlage, und das soll
 * man sehen statt eines falschen Schnitts (no-silent-fallbacks).
 */
export function rekonstruierePrompt(
  p: Pick<CacheParams, 'question' | 'answerLength' | 'targetLanguage' | 'character' | 'accessPerspective' | 'socialContext' | 'genderInclusive' | 'facetsSelected' | 'antwortregeln'>,
  facetDefs: PromptFacetDef[],
  uiLocale?: string,
): PromptTeil[] {
  const nachrichten = buildChatMessages(p.question, [], p.answerLength ?? ANSWER_LENGTH_DEFAULT, {
    targetLanguage: p.targetLanguage,
    character: p.character,
    accessPerspective: p.accessPerspective,
    socialContext: p.socialContext,
    genderInclusive: p.genderInclusive,
    antwortregeln: p.antwortregeln,
    filters: p.facetsSelected,
    facetDefs,
    uiLocale,
  })
  const system = nachrichten.filter((n) => n.role === 'system')
  const frage = nachrichten[nachrichten.length - 1]
  const t = frage && frage.role === 'user' ? frage.content : ''
  const a = schnitt(t, QUELLEN, t.indexOf(p.question) + p.question.length)
  const b = a ? schnitt(t, VORGABEN, a.bis) : null
  const c = b ? schnitt(t, BESCHREIBUNGEN, b.bis) : null
  if (!a || !b || !c) throw new Error('Prompt-Rekonstruktion: Der Prompt-Bau traegt die erwarteten Marken nicht (Sources / Requirements / Available descriptions)')
  const rest = t.slice(c.bis).trim()
  return [
    ...system.map((n): PromptTeil => ({ art: 'text', rolle: 'system', text: n.content })),
    { art: 'verlauf' },
    { art: 'text', rolle: 'user', text: t.slice(0, a.bis).trimEnd() },
    { art: 'quellen' },
    { art: 'text', rolle: 'user', text: t.slice(b.bis - VORGABEN.length, c.bis).trim() },
    { art: 'beschreibungen' },
    ...(rest !== '' ? [{ art: 'text', rolle: 'user', text: rest } as PromptTeil] : []),
  ]
}
