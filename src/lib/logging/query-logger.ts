import type { QueryLog, QueryRetrievalStep } from '@/types/query-log'
import { insertQueryLog, appendRetrievalStep as repoAppend, updateQueryLogPartial } from '@/lib/db/queries-repo'

function redactPrompt(prompt: string): string {
  // einfache Geheimnis-Redaktion: API-Keys/Token-ähnliche Muster maskieren
  return prompt.replace(/[A-Za-z0-9_\-]{24,}/g, '***')
}

function clampSnippet(text: string | undefined, max = 300): string | undefined {
  if (!text) return undefined
  const t = String(text)
  return t.length > max ? t.slice(0, max) : t
}

export async function startQueryLog(context: {
  libraryId: string
  chatId?: string // Sitzung der Frage; die Themenuebersicht (`toc`) hat keine (D8)
  userEmail?: string // Optional: für authentifizierte Nutzer
  sessionId?: string // Optional: für anonyme Nutzer
  question: string
  mode: QueryLog['mode']
  queryType?: QueryLog['queryType'] // 'toc' für Inhaltsverzeichnis, 'question' für normale Fragen
  answerLength?: QueryLog['answerLength']
  retriever?: QueryLog['retriever']
  targetLanguage?: QueryLog['targetLanguage']
  character?: QueryLog['character']
  accessPerspective?: QueryLog['accessPerspective']
  socialContext?: QueryLog['socialContext']
  genderInclusive?: QueryLog['genderInclusive']
  facetsSelected?: Record<string, unknown>
  filtersNormalized?: Record<string, unknown>
  documentCount?: number // Optional: Bereits berechnete Dokumentenanzahl (wird sonst in insertQueryLog berechnet)
  llmModel?: string // Optional: Teil des Cache-Kontexts
  antwortregeln?: string // Optional: aufgelöste Antwortregeln der Library, Teil des Cache-Kontexts (m2)
  facettenKontext?: string // Optional: Labels und Wörterbuch der Facetten, Teil des Cache-Kontexts (m3)
  regelsatz?: string // Optional: Name des benannten Regelsatzes einer Website-Sektion (?rules=<name>, 09.11.2026) — nur Anzeige
}): Promise<string> {
  // Validierung: Entweder userEmail ODER sessionId muss vorhanden sein
  if (!context.userEmail && !context.sessionId) {
    throw new Error('Entweder userEmail oder sessionId muss angegeben werden')
  }
  
  return insertQueryLog({ ...context, status: 'pending' })
}

export async function appendRetrievalStep(queryId: string, step: QueryRetrievalStep): Promise<void> {
  // Snippets kürzen
  const safe: QueryRetrievalStep = {
    ...step,
    results: Array.isArray(step.results)
      ? step.results.map(r => ({ ...r, snippet: clampSnippet(r.snippet) }))
      : step.results,
  }
  await repoAppend(queryId, safe)
}

export function markStepStart(partial: Omit<QueryRetrievalStep, 'endedAt' | 'timingMs' | 'results'> & { startedAt?: Date }): QueryRetrievalStep {
  return { ...partial, startedAt: partial.startedAt || new Date() } as QueryRetrievalStep
}

export function markStepEnd(step: QueryRetrievalStep): QueryRetrievalStep {
  const endedAt = new Date()
  const timingMs = typeof step.startedAt?.getTime === 'function' ? Math.max(0, endedAt.getTime() - step.startedAt.getTime()) : step.timingMs
  return { ...step, endedAt, timingMs }
}

export async function setPrompt(
  queryId: string,
  payload: { provider: import('@/types/query-log').QueryPromptInfo['provider']; model: string; temperature?: number; prompt: string; teile?: import('@/lib/chat/prompt-teile').PromptTeil[] }
): Promise<void> {
  await updateQueryLogPartial(queryId, {
    prompt: {
      provider: payload.provider,
      model: payload.model,
      temperature: payload.temperature,
      prompt: redactPrompt(payload.prompt),
      // Dieselbe Maskierung wie am flachen Text.
      ...(payload.teile ? { teile: payload.teile.map((t) => (t.art === 'text' ? { ...t, text: redactPrompt(t.text) } : t)) } : {}),
    },
  })
}

export async function finalizeQueryLog(queryId: string, payload: { answer: string; sources?: QueryLog['sources']; references?: QueryLog['references']; suggestedQuestions?: QueryLog['suggestedQuestions']; timing?: QueryLog['timing']; tokenUsage?: QueryLog['tokenUsage']; storyTopicsData?: QueryLog['storyTopicsData']; shortTitle?: QueryLog['shortTitle']; nachpruefung?: QueryLog['nachpruefung'] }): Promise<void> {
  await updateQueryLogPartial(queryId, {
    status: 'ok',
    answer: payload.answer,
    sources: payload.sources,
    references: payload.references,
    suggestedQuestions: payload.suggestedQuestions,
    timing: payload.timing,
    tokenUsage: payload.tokenUsage,
    storyTopicsData: payload.storyTopicsData,
    // D5: nur setzen, wenn vorhanden — sonst bliebe ein leeres Feld im Log stehen.
    ...(payload.shortTitle !== undefined ? { shortTitle: payload.shortTitle } : {}),
    // m4: Nachprüfung nur mit Befund ablegen.
    ...(payload.nachpruefung !== undefined ? { nachpruefung: payload.nachpruefung } : {}),
  })
}

export async function failQueryLog(queryId: string, error: { message: string; stage?: string }): Promise<void> {
  await updateQueryLogPartial(queryId, { status: 'error', error })
}

export async function setQuestionAnalysis(
  queryId: string,
  analysis: import('@/types/query-log').QuestionAnalysisInfo
): Promise<void> {
  await updateQueryLogPartial(queryId, { questionAnalysis: analysis })
}




