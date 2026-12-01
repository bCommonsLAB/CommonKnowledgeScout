/**
 * Prompt-Einsicht (Owner 02.12.2026, Transparenz): was fuer eine Antwort an
 * das Sprachmodell ging — fuer die Person, der die Antwort gehoert.
 *
 * Gezeigt werden TEILE (`prompt-teile.ts`): Anweisungen und Frage im Wortlaut,
 * Quellen und frueheres Gespraech nur benannt. Kommt die Antwort aus dem
 * Antwort-Cache, hat das eigene Log keinen Prompt: Er wurde bei einer
 * frueheren, gleichen Frage gesendet. Dann folgt die Einsicht der Kette
 * `cachedQueryId` zum Log, das wirklich gerechnet hat.
 *
 * SCHUTZ: Der flache Log-Text (`prompt.prompt`) kann den Gespraechsverlauf
 * seiner Sitzung enthalten. Von einem FREMDEN Log werden deshalb nur die
 * gespeicherten Teile gezeigt (`prompt.teile`, ohne Gespraech und Quellen).
 * Aeltere fremde Logs ohne Teile: ausdruecklich „nicht einsehbar" — aus
 * fremdem Text wird nichts herausgeschnitten. Nur am EIGENEN aelteren Log
 * werden die Teile aus dem Text abgeleitet.
 */

import type { QueryLog, QueryPromptInfo } from '@/types/query-log'
import { promptTeileAusText, type PromptTeil } from './prompt-teile'

/** Was die Einsicht von einem Log braucht. */
export type PromptQuelle = Pick<QueryLog, 'queryId' | 'prompt' | 'retrieval' | 'userEmail' | 'sessionId'>

export interface PromptLeser {
  userEmail?: string
  sessionId?: string
}

export type PromptEinsicht =
  /** Die Teile dieses Logs oder — `ausCache` — der frueheren, gleichen Frage. */
  | { status: 'ok'; ausCache: boolean; teile: PromptTeil[]; model: string; provider: QueryPromptInfo['provider']; temperature?: number }
  /** Antwort aus dem Cache einer anderen Sitzung, deren aelteres Log keine Teile traegt. */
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
      const gespeichert = Array.isArray(p.teile) && p.teile.length > 0 ? p.teile : null
      if (!eigen && !gespeichert) return { status: 'nicht_einsehbar' }
      return { status: 'ok', ausCache: log !== eigenes, teile: gespeichert ?? promptTeileAusText(p.prompt), model: p.model, provider: p.provider, ...(p.temperature !== undefined ? { temperature: p.temperature } : {}) }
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
