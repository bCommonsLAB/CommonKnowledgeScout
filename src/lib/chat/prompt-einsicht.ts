/**
 * Prompt-Einsicht (Owner 02.12.2026, Transparenz): der Text, der fuer eine
 * Antwort an das Sprachmodell ging — fuer die Person, der die Antwort gehoert.
 *
 * Der Text steht am Fragen-Log (`prompt.prompt`, lange Kennungen maskiert).
 * Kommt die Antwort aus dem Antwort-Cache, hat das eigene Log keinen Text:
 * Er wurde bei einer frueheren, gleichen Frage gesendet. Dann folgt die
 * Einsicht der Kette `cachedQueryId` zum Log, das wirklich gerechnet hat.
 *
 * SCHUTZ: Ein Prompt kann den Gespraechsverlauf seiner Sitzung enthalten
 * (fruehere Fragen und Antworten). Der Text eines FREMDEN Logs wird deshalb
 * nur gezeigt, wenn das Log belegt, dass kein Verlauf mitging
 * (`verlaufNachrichten === 0`). Aeltere Logs tragen das Feld nicht — dann
 * heisst die Auskunft ausdruecklich „nicht einsehbar", es wird nichts geraten
 * und nichts herausgeschnitten.
 */

import type { QueryLog, QueryPromptInfo } from '@/types/query-log'

/** Was die Einsicht von einem Log braucht. */
export type PromptQuelle = Pick<QueryLog, 'queryId' | 'prompt' | 'retrieval' | 'userEmail' | 'sessionId'>

export interface PromptLeser {
  userEmail?: string
  sessionId?: string
}

export type PromptEinsicht =
  /** Der Text dieses Logs oder — `ausCache` — der frueheren, gleichen Frage. */
  | { status: 'ok'; ausCache: boolean; text: string; model: string; provider: QueryPromptInfo['provider']; temperature?: number }
  /** Antwort aus dem Cache; der gesendete Text kann den Verlauf einer anderen Sitzung enthalten. */
  | { status: 'nicht_einsehbar' }
  /** Kein gesendeter Text gespeichert (z. B. Log vor Einfuehrung, Kette endet ohne Text). */
  | { status: 'fehlt' }

/** Hoechste Laenge der Kette Cache-Treffer → Cache-Treffer → … → gerechnetes Log. */
export const PROMPT_KETTE_MAX = 8

function cacheVorgaenger(log: PromptQuelle): string | undefined {
  const schritt = (log.retrieval ?? []).find((s) => s.stage === 'cache_check' && s.cacheFound === true && typeof s.cachedQueryId === 'string' && s.cachedQueryId !== '')
  return schritt?.cachedQueryId
}

function gehoertLeser(log: PromptQuelle, leser: PromptLeser): boolean {
  if (leser.userEmail) return log.userEmail === leser.userEmail
  return Boolean(leser.sessionId) && log.sessionId === leser.sessionId
}

/**
 * `eigenes` ist das Log des Lesers (Zugriff schon geprueft). `ladeLog` holt
 * ein Log derselben Library ohne Besitzerpruefung — die Pruefung, was davon
 * gezeigt wird, steht hier.
 */
export async function lesePromptEinsicht(
  eigenes: PromptQuelle,
  leser: PromptLeser,
  ladeLog: (queryId: string) => Promise<PromptQuelle | null>,
): Promise<PromptEinsicht> {
  let log = eigenes
  const gesehen = new Set<string>([eigenes.queryId])
  for (let schritt = 0; schritt <= PROMPT_KETTE_MAX; schritt += 1) {
    const p = log.prompt
    if (p && typeof p.prompt === 'string' && p.prompt.trim() !== '') {
      const eigen = log === eigenes || gehoertLeser(log, leser)
      if (!eigen && p.verlaufNachrichten !== 0) return { status: 'nicht_einsehbar' }
      return { status: 'ok', ausCache: log !== eigenes, text: p.prompt, model: p.model, provider: p.provider, ...(p.temperature !== undefined ? { temperature: p.temperature } : {}) }
    }
    const vorgaenger = cacheVorgaenger(log)
    if (!vorgaenger || gesehen.has(vorgaenger)) return { status: 'fehlt' }
    gesehen.add(vorgaenger)
    const naechstes = await ladeLog(vorgaenger)
    if (!naechstes) return { status: 'fehlt' }
    log = naechstes
  }
  return { status: 'fehlt' }
}
