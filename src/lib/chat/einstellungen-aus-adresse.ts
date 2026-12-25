/**
 * Chat-Einstellungen einer Frage aus der Adresse: Sprache, Perspektive und Regelsatz; was dort
 * fehlt, kommt aus der Konfiguration der Library.
 *
 * Gemeinsam fuer den Antwort-Stream und die Prompt-Vorschau (25.12.2026): Was die Vorschau zeigt,
 * muss dieselbe Aufloesung nehmen wie die Frage danach — zwei Fassungen liefen auseinander.
 */

import type { LibraryChatContext } from '@/lib/chat/loader'
import { waehleAntwortregeln } from '@/lib/chat/antwortregeln'
import {
  isValidSocialContext,
  isValidTargetLanguage,
  normalizeAccessPerspectiveToArray,
  normalizeCharacterToArray,
  parseAccessPerspectiveFromUrlParam,
  parseCharacterFromUrlParam,
} from '@/lib/chat/constants'

/** Name des Regelsatzes aus `?rules=<name>`; ohne Angabe `undefined` (dann gilt `antwortregeln`). */
export function regelsatzAusAdresse(params: URLSearchParams): string | undefined {
  return params.get('rules')?.trim() || undefined
}

/** Wirft bei einem unbekannten Regelsatz (`waehleAntwortregeln`). */
export function einstellungenAusAdresse(params: URLSearchParams, chat: LibraryChatContext['chat']) {
  const targetLanguage = params.get('targetLanguage')
  const socialContext = params.get('socialContext')
  const genderInclusive = params.get('genderInclusive')
  return {
    ...chat,
    // Der Orchestrator liest `chatConfig.antwortregeln` — hier steht deshalb der gewählte Text.
    antwortregeln: waehleAntwortregeln(chat, regelsatzAusAdresse(params)),
    targetLanguage: isValidTargetLanguage(targetLanguage) ? targetLanguage : chat.targetLanguage,
    character: parseCharacterFromUrlParam(params.get('character')) ?? normalizeCharacterToArray(chat.character),
    accessPerspective: parseAccessPerspectiveFromUrlParam(params.get('accessPerspective')) ?? normalizeAccessPerspectiveToArray(chat.accessPerspective),
    socialContext: isValidSocialContext(socialContext) ? socialContext : chat.socialContext,
    genderInclusive: genderInclusive === 'true' ? true : genderInclusive === 'false' ? false : chat.genderInclusive ?? false,
  }
}
