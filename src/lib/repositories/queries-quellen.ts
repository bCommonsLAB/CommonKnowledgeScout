/**
 * @fileoverview Welche gespeicherten Fragen und Antworten verwenden eine Quelle?
 * Reine Regeln, gleich fuer MongoDB und SQL (chat-contracts §5, shadow-twin-contracts §10).
 *
 * Eine Antwort nennt ihre Quellen in Belegen, Treffern und Prompt-Quellen. Die
 * Treffer tragen die Kennung des Vektors: `<fileId>`, `<fileId>-<Nr>`,
 * `<fileId>-chap-<…>`, `<fileId>-meta`. Antworten aus dem Speicher
 * verweisen nur auf das Original (`cachedQueryId`) und gehoeren mit dazu.
 */
import type { QueryLog } from '@/types/query-log'

export interface FragenBezug {
  queryId: string
  /** Alles, was im Eintrag auf Dokumente oder Vektoren zeigt. */
  kennungen: string[]
  /** Eintraege, deren Antwort hier aus dem Speicher kam. */
  uebernommenVon: string[]
  /** Fehlt bei Themenuebersichten: Sie haengen an keinem Chat. */
  chatId?: string
  zeit: Date
}

const VEKTOR_ENDE = /^-(\d+|meta|chap-.*)$/s

/** Exakt oder mit Vektor-Ende: `a` trifft `a-3`, aber nie `ab` oder `a-anhang`. */
export function zeigtAufQuelle(kennung: string, sourceIds: ReadonlySet<string>): boolean {
  if (sourceIds.has(kennung)) return true
  for (let i = kennung.indexOf('-'); i > 0; i = kennung.indexOf('-', i + 1)) {
    if (sourceIds.has(kennung.slice(0, i)) && VEKTOR_ENDE.test(kennung.slice(i))) return true
  }
  return false
}

/** queryIds aller Eintraege, die eine der Quellen verwenden, auch ueber den Antwort-Speicher. */
export function fragenMitQuellen(bezuege: readonly FragenBezug[], sourceIds: readonly string[]): string[] {
  const quellen = new Set(sourceIds)
  const treffer = new Set(bezuege.filter((b) => b.kennungen.some((k) => zeigtAufQuelle(k, quellen))).map((b) => b.queryId))
  for (let vorher = -1; vorher !== treffer.size;) {
    vorher = treffer.size
    for (const b of bezuege) if (b.uebernommenVon.some((id) => treffer.has(id))) treffer.add(b.queryId)
  }
  return [...treffer]
}

/**
 * Eintraege, die im selben Chat NACH einem Treffer stehen: Sie bekamen den
 * Verlauf mit und koennen seinen Inhalt weitertragen, auch ohne Quellenangabe.
 * Kopien aus dem Antwort-Speicher und was dort folgt zaehlen mit.
 */
export function folgeFragen(bezuege: readonly FragenBezug[], treffer: readonly string[]): string[] {
  const alle = new Set(treffer)
  for (let vorher = -1; vorher !== alle.size;) {
    vorher = alle.size
    const abWann = new Map<string, number>()
    for (const b of bezuege) if (b.chatId && alle.has(b.queryId)) abWann.set(b.chatId, Math.min(b.zeit.getTime(), abWann.get(b.chatId) ?? Infinity))
    for (const b of bezuege) {
      if ((b.chatId && b.zeit.getTime() >= (abWann.get(b.chatId) ?? Infinity)) || b.uebernommenVon.some((id) => alle.has(id))) alle.add(b.queryId)
    }
  }
  const direkt = new Set(treffer)
  return [...alle].filter((id) => !direkt.has(id))
}

/** Was von einem beantworteten Eintrag bleibt: die Zahlen der Verbrauchsseite, kein Text, keine Quelle. */
export function verbrauchsRest(log: Partial<QueryLog>): Partial<QueryLog> {
  const rest = {
    nurVerbrauch: true as const,
    ...(log.tokenUsage ? { tokenUsage: { totalTokens: log.tokenUsage.totalTokens, cost: log.tokenUsage.cost } } : {}),
    ...(log.prompt?.model ? { prompt: { model: log.prompt.model } } : {}),
    ...(log.cacheParams ? { cacheParams: { llmModel: log.cacheParams.llmModel, queryType: log.cacheParams.queryType } } : {}),
    ...(log.queryType ? { queryType: log.queryType } : {}),
    ...(Array.isArray(log.retrieval) && log.retrieval.some((s) => s.cacheFound !== undefined)
      ? { retrieval: log.retrieval.filter((s) => s.cacheFound !== undefined).map((s) => ({ cacheFound: s.cacheFound })) } : {}),
  }
  return JSON.parse(JSON.stringify(rest)) as Partial<QueryLog>
}
