/**
 * @fileoverview Prompt Building Utilities - Chat Prompt Construction
 * 
 * @description
 * Provides utilities for building chat prompts including context formatting,
 * source descriptions, and prompt templates. Handles character instructions,
 * social context, target language, and gender-inclusive formulations.
 * 
 * @module chat
 * 
 * @exports
 * - buildPrompt: Builds regular chat prompt (legacy)
 * - buildTOCPrompt: Builds TOC (Table of Contents) prompt for story mode (legacy)
 * - buildChatMessages: Builds messages array for chat prompts (new)
 * - buildTOCMessages: Builds messages array for TOC prompts (new)
 * - buildChatHistoryMessages: Converts chat history to messages array
 * - getSourceDescription: Creates user-friendly source descriptions
 * - buildContext: Formats sources into context string
 * 
 * @usedIn
 * - src/lib/chat/orchestrator.ts: Orchestrator uses prompt builders
 * - src/app/api/chat: API routes may use prompt utilities
 * 
 * @dependencies
 * - @/types/retriever: RetrievedSource type
 * - @/lib/chat/constants: Chat constants for instructions
 */

import type { RetrievedSource } from '@/types/retriever'
import { beschreibeDokumente, dokumenteNummerieren, nummerFuerQuelle } from './zitatmarken'
import type { Character, TargetLanguage, AccessPerspective } from '../constants'
import {
  CHARACTER_INSTRUCTIONS,
  CHARACTER_DEFAULT,
  SOCIAL_CONTEXT_INSTRUCTIONS,
  SOCIAL_CONTEXT_DEFAULT,
  ACCESS_PERSPECTIVE_INSTRUCTIONS,
  ACCESS_PERSPECTIVE_DEFAULT,
  getGenderInclusiveInstruction,
  combineCharacterInstructions,
  combineAccessPerspectiveInstructions,
  AnswerLength,
  SocialContext,
} from '../constants'
import type { FacetWert } from '../facet-werte'
import { languageInstruction, languageReminder, tocLanguageReminder, verlaufFuerSprache, type VerlaufsPaar } from './sprachanweisung'
import { STANDPUNKTE_ERINNERUNG, STANDPUNKTE_REGEL } from './standpunkte'
import { formatiereQuellenMetadaten, type KontextFacette } from '../quellen-kontext'

/** Überschrift der Regel-Sektion in der System-Message (Chat und TOC). */
export const ANTWORTREGELN_UEBERSCHRIFT = 'Library Rules (how to speak about these contents — binding):'

/**
 * Library-Regeln in der User-Message (Owner 10.11.2026, SFSCON-Startseite; entschaerft 01.12.2026).
 *
 * Befund 10.11.: Die Regeln stehen in der System-Message ganz vorn, die allgemeinen
 * Formatvorgaben (Ueberschriften, Laenge, Beispiel mit `##`) ganz hinten nach allen Quellen —
 * das Modell folgte dort den Formatvorgaben und schrieb trotz Regelsatz „ein Absatz je Vortrag"
 * einen gegliederten Aufsatz. Abhilfe damals: eine Vorrang-Zeile („die Regeln ERSETZEN die
 * Stil-Vorgabe oben") und die Regeln WOERTLICH am Ende der User-Message.
 *
 * Seit 01.12.2026 wird der Widerspruch nicht mehr gesendet statt ueberstimmt: Hat die Library
 * Regeln, entfallen Stil-/Laengenvorgabe und die Zeile „Markdown mit Ueberschriften, Listen";
 * an ihrer Stelle steht `ANTWORTREGELN_VORRANG` als EINZIGE Formatvorgabe. Das Beispiel des
 * Ausgabeformats traegt keine Ueberschrift mehr vor. Die Wiederholung am Ende bleibt — sie war
 * bei langen Quellen (80 000 Token) noetig, weil das Modell dort zuletzt liest.
 * Ohne Regeln bleiben Stil- und Markdown-Zeile; dazu die Grundregel „Standpunkte" (`standpunkte.ts`).
 */
export const ANTWORTREGELN_VORRANG =
  'Structure, formatting and length of the answer follow the Library Rules in the system message (repeated at the end of this message). Write the answer in Markdown.'

/** Ueberschrift der wiederholten Regeln am Ende der User-Message (siehe `ANTWORTREGELN_VORRANG`). */
export const ANTWORTREGELN_WIEDERHOLUNG =
  'Library Rules (binding, repeated from the system message — the "answer" field MUST follow them):'

/**
 * Facetten-Definition, wie der Prompt sie braucht: Label für Filter-Text und
 * Quellen-Header, Wörterbuch (`werte`) für den Bedeutungskontext je Textstelle (m3).
 */
export interface PromptFacetDef {
  metaKey: string
  label?: string
  type: string
  werte?: FacetWert[]
}

/**
 * Erstellt eine benutzerfreundliche Beschreibung für eine Quelle
 * Statt "Chunk 18" → "Slide-Seite 2" oder "Videotranskript Textchunk 5" etc.
 * 
 * @export für serverseitige Referenzen-Generierung
 */
export function getSourceDescription(source: RetrievedSource): string {
  // Check sourceType (if available)
  if (source.sourceType === 'slides' && source.slidePageNum !== undefined) {
    return `Slide page ${source.slidePageNum}${source.slideTitle ? `: ${source.slideTitle}` : ''}`
  }
  if (source.sourceType === 'video_transcript') {
    // Video transcripts are chunked sequentially
    // Use chunkIndex + 1 as text chunk number (better than nothing)
    // TODO: Could be replaced by a real text chunk number later
    const sectionNum = source.chunkIndex !== undefined ? source.chunkIndex + 1 : undefined
    return sectionNum ? `Video transcript chunk ${sectionNum}` : 'Video transcript'
  }
  if (source.sourceType === 'body') {
    // Body chunks are sequential but cannot be precisely located
    const sectionNum = source.chunkIndex !== undefined ? source.chunkIndex + 1 : undefined
    return sectionNum ? `Markdown body chunk ${sectionNum}` : 'Markdown body'
  }
  if (source.sourceType === 'chapter' && source.chapterTitle) {
    return `Chapter "${source.chapterTitle}"${source.chapterOrder !== undefined ? ` (${source.chapterOrder})` : ''}`
  }
  if (source.sourceType === 'anhang') {
    // Unsichtbarer Ingest-Anhang: Transkript einer verbundenen Quelle (Audio, PDF, …)
    const nr = source.anhangIndex !== undefined ? ` ${source.anhangIndex}` : ''
    const quelle = source.anhangQuelle ? `: ${source.anhangQuelle}` : ''
    const seite = source.page !== undefined ? `, Seite ${source.page}` : ''
    return `Anhang${nr}${quelle}${seite}`
  }

  // Fallback: Check metadata even without sourceType (for older documents)
  if (source.chapterTitle) {
    return `Chapter "${source.chapterTitle}"${source.chapterOrder !== undefined ? ` (${source.chapterOrder})` : ''}`
  }
  if (source.slidePageNum !== undefined) {
    return `Slide page ${source.slidePageNum}${source.slideTitle ? `: ${source.slideTitle}` : ''}`
  }
  
  // Last fallback: Use chunkIndex if available
  if (source.chunkIndex !== undefined) {
    return `Text chunk ${source.chunkIndex + 1}`
  }
  return 'Unknown source'
}

/**
 * D7: Quellen tragen die Nummer ihres DOKUMENTS (Reihenfolge der ersten
 * Nennung); mehrere Textstellen desselben Dokuments teilen sich eine Nummer
 * und werden als „passage i/n" ausgewiesen.
 *
 * Jede Textstelle geht GANZ in den Prompt. Wie viel Text insgesamt hineinpasst,
 * entscheidet der Retriever mit seinem Zeichenbudget — er rechnet dabei mit der
 * vollen Laenge jeder Stelle. Frueher schnitt diese Funktion zusaetzlich nach
 * 800 Zeichen ab: Bei Chunks von 1000 Zeichen fehlte dem Modell das letzte
 * Fuenftel jeder Stelle, mitten im Satz (Befund 26.11.2026, „genau dort
 * abgeschnitten, wo das Beispiel beginnt"). `perSnippetLimit` kuerzt nur noch,
 * wenn ein Aufrufer es ausdruecklich verlangt.
 */
export function buildContext(
  sources: RetrievedSource[],
  perSnippetLimit?: number,
  /** m3: Labels und Wörterbuch für den Bedeutungskontext je Textstelle; ohne Defs Rohwerte. */
  facetDefs?: ReadonlyArray<KontextFacette>,
): string {
  const gruppen = dokumenteNummerieren(sources)
  return sources
    .map((s) => {
      const description = getSourceDescription(s)
      const nummer = nummerFuerQuelle(gruppen, s)
      const gruppe = gruppen.find((g) => g.nummer === nummer)
      const stelle = gruppe ? `passage ${gruppe.sources.indexOf(s) + 1}/${gruppe.sources.length}, ` : ''

      // Facettenwerte der Textstelle als Klartext mit Bedeutung (quellen-kontext.ts)
      const metadataParts = formatiereQuellenMetadaten(s.metadata, facetDefs)
      const metadataLine = metadataParts.length > 0 ? ` | ${metadataParts.join(' | ')}` : ''
      
      return `Source [${nummer ?? '?'}] ${s.fileName ?? s.id} (${stelle}${description}, Score ${typeof s.score === 'number' ? s.score.toFixed(3) : 'n/a'}${metadataLine}):\n${perSnippetLimit === undefined ? (s.text ?? '') : (s.text ?? '').slice(0, perSnippetLimit)}`
    })
    .join('\n\n')
}

export function styleInstruction(answerLength: AnswerLength): string {
  // Aufbau nach Standpunkten statt Zusammenfassung vorweg (Owner 26.12.2026, `standpunkte.ts`).
  if (answerLength === 'unbegrenzt') {
    return 'Write a comprehensive, in-depth answer (approx. 2000–4000 words or more) in Markdown format. Use headings (##, ###), lists (-), **bold** for important terms, and well-structured paragraphs. Include: 1) A short orientation: which kinds of sources speak and which viewpoints there are, 2) The viewpoints in detail, each with its context, reasons and examples from the sources, 3) What the sources have in common, 4) Where they differ or contradict each other, 5) What remains open. Cover all relevant information from the sources in depth.'
  }
  if (answerLength === 'ausführlich') {
    return 'Write a structured, comprehensive answer (approx. 250–600 words) in Markdown format: Use headings (##), lists (-), **bold** for important terms, and paragraphs for better readability. Start with 1–2 sentences that name the viewpoints found, then present them in paragraphs or bullet points, including what they share and where they differ. Avoid filler words.'
  }
  if (answerLength === 'mittel') {
    return 'Write a medium-length answer (approx. 120–250 words) in Markdown format: Use lists (-), **bold** for important terms, and paragraphs. 3–6 sentences or a short list of the most important viewpoints, with what they share and where they differ. Direct and precise.'
  }
  return 'Write a concise answer (1–3 sentences, max. 120 words) in Markdown format: Use **bold** for important terms if necessary. No introduction; name the most important common ground and the most important difference between the sources.'
}

/**
 * Erstellt Charakter/Perspektive-Anweisung basierend auf Konfiguration.
 * Verwendet die zentrale Character-Instructions aus lib/chat/constants.ts.
 * Unterstützt mehrere Character-Werte (Array) für kombinierte Perspektiven.
 */
function getCharacterInstruction(character: Character | Character[]): string {
  if (Array.isArray(character)) {
    return combineCharacterInstructions(character)
  }
  return CHARACTER_INSTRUCTIONS[character] || combineCharacterInstructions(CHARACTER_DEFAULT)
}

/**
 * Erstellt Sprachkontext-Anweisung basierend auf Konfiguration
 * Verwendet die zentrale SocialContext-Instructions aus lib/chat/constants.ts.
 */
function getSocialContextInstruction(socialContext: SocialContext): string {
  return SOCIAL_CONTEXT_INSTRUCTIONS[socialContext] || SOCIAL_CONTEXT_INSTRUCTIONS[SOCIAL_CONTEXT_DEFAULT]
}

/**
 * Erstellt Zugangsperspektive-Anweisung basierend auf Konfiguration.
 * Verwendet die zentrale AccessPerspective-Instructions aus lib/chat/constants.ts.
 * Unterstützt mehrere AccessPerspective-Werte (Array) für kombinierte Perspektiven.
 * 'undefined' wird herausgefiltert und führt zu einer leeren Instruction.
 */
function getAccessPerspectiveInstruction(accessPerspective: AccessPerspective | AccessPerspective[]): string {
  if (Array.isArray(accessPerspective)) {
    return combineAccessPerspectiveInstructions(accessPerspective)
  }
  // Wenn 'undefined', gib leeren String zurück
  if (accessPerspective === 'undefined') {
    return ''
  }
  return ACCESS_PERSPECTIVE_INSTRUCTIONS[accessPerspective] || combineAccessPerspectiveInstructions(ACCESS_PERSPECTIVE_DEFAULT)
}

/**
 * Konvertiert Chat-Historie zu Messages-Array für LLM
 * 
 * @param history Chat-Historie mit question/answer Paaren
 * @returns Array von user/assistant Messages
 */
export function buildChatHistoryMessages(
  history: Array<{ question: string; answer: string }>
): Array<{ role: 'user' | 'assistant'; content: string }> {
  if (!history || history.length === 0) return []
  
  const messages: Array<{ role: 'user' | 'assistant'; content: string }> = []
  for (const item of history) {
    messages.push({ role: 'user', content: item.question })
    messages.push({ role: 'assistant', content: item.answer })
  }
  return messages
}

/**
 * Formats chat history for LLM prompt (legacy - wird nicht mehr verwendet)
 * @deprecated Verwende buildChatHistoryMessages() für echtes Messages-Array
 */
function formatChatHistory(history: Array<{ question: string; answer: string }>): string {
  if (!history || history.length === 0) return ''
  
  return history.map((item, index) => {
    return `Previous question ${index + 1}:
${item.question}

Answer:
${item.answer}`
  }).join('\n\n---\n\n')
}

/**
 * Erstellt alle System-Prompt-Komponenten basierend auf Konfiguration.
 * Wiederverwendbar für buildPrompt und buildTOCPrompt.
 */
function buildSystemPromptComponents(options?: {
  targetLanguage?: TargetLanguage
  character?: Character | Character[]
  accessPerspective?: AccessPerspective | AccessPerspective[]
  socialContext?: SocialContext
  genderInclusive?: boolean
  uiLocale?: string
}): {
  characterInstruction: string
  accessPerspectiveInstruction: string
  socialContextInstruction: string
  genderInclusiveInstruction: string
  languageInstruction: string
} {
  return {
    characterInstruction: options?.character ? getCharacterInstruction(options.character) : '',
    accessPerspectiveInstruction: options?.accessPerspective ? getAccessPerspectiveInstruction(options.accessPerspective) : '',
    socialContextInstruction: options?.socialContext ? getSocialContextInstruction(options.socialContext) : '',
    genderInclusiveInstruction: options?.genderInclusive !== undefined ? getGenderInclusiveInstruction(options.genderInclusive) : '',
    languageInstruction: options?.targetLanguage ? languageInstruction(options.targetLanguage, options.uiLocale) : languageInstruction('de'),
  }
}

/**
 * Erstellt Filter-Text für den Prompt basierend auf Facetten-Definitionen.
 * Wiederverwendbar für buildPrompt und buildTOCPrompt.
 */
function buildFacetFilterText(
  filters: Record<string, unknown> | undefined,
  facetDefs: Array<{ metaKey: string; label?: string; type: string }> | undefined
): string[] {
  const filterParts: string[] = []
  if (!filters || !facetDefs || Object.keys(filters).length === 0) {
    return filterParts
  }
  
  for (const def of facetDefs) {
    const filterValue = filters[def.metaKey]
    if (filterValue === undefined || filterValue === null) continue
    
    const label = def.label || def.metaKey
    let valueText = ''
    if (Array.isArray(filterValue)) {
      valueText = filterValue.map(v => String(v)).join(', ')
    } else if (typeof filterValue === 'object' && '$in' in filterValue && Array.isArray(filterValue.$in)) {
      valueText = (filterValue.$in as unknown[]).map(v => String(v)).join(', ')
    } else {
      valueText = String(filterValue)
    }
    if (valueText) {
      filterParts.push(`${label}: ${valueText}`)
    }
  }
  
  return filterParts
}

/**
 * Message-Typ für LLM Messages-Array
 */
export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }

/**
 * Erstellt System-Message für Chat-Prompts
 * 
 * @param options Konfiguration für Sprache, Character, Perspektive, etc.
 * @returns System-Message mit allen Anweisungen
 */
export function buildSystemMessage(options?: {
  targetLanguage?: TargetLanguage
  character?: Character | Character[]
  accessPerspective?: AccessPerspective | AccessPerspective[]
  socialContext?: SocialContext
  genderInclusive?: boolean
  uiLocale?: string
  /** Aufgelöste Antwortregeln der Library (Markdown), siehe antwortregeln.ts */
  antwortregeln?: string
}): ChatMessage {
  const promptComponents = buildSystemPromptComponents(options)
  const { characterInstruction, accessPerspectiveInstruction, socialContextInstruction, genderInclusiveInstruction, languageInstruction } = promptComponents

  const systemParts: string[] = ['You are a precise assistant. Answer the question exclusively based on the provided sources.']

  // Regeln dieser Library zuerst nach der Rolle: sie bestimmen, WIE über die
  // Inhalte gesprochen werden darf (z. B. Status als Zuschreibung), und gehen
  // Sprach-/Charakter-Anweisungen voraus.
  if (options?.antwortregeln?.trim()) {
    systemParts.push(`\n\n${ANTWORTREGELN_UEBERSCHRIFT}\n${options.antwortregeln}`)
  } else {
    systemParts.push(`\n\n${STANDPUNKTE_REGEL}`)
  }
  
  if (languageInstruction) {
    systemParts.push(`\nLanguage Instructions:\n${languageInstruction}`)
  }
  if (characterInstruction) {
    systemParts.push(`\nUser Character Instructions:\n${characterInstruction}`)
  }
  if (accessPerspectiveInstruction) {
    systemParts.push(`\nUser Perspective Instructions:\n${accessPerspectiveInstruction}`)
  }
  if (socialContextInstruction) {
    systemParts.push(`\nSocial Context Instructions:\n${socialContextInstruction}`)
  }
  if (genderInclusiveInstruction) {
    systemParts.push(`\nGender Inclusive Instructions:\n${genderInclusiveInstruction}`)
  }
  
  return {
    role: 'system',
    content: systemParts.join('')
  }
}

/**
 * Erstellt User-Message für Chat-Prompts mit Frage, Sources und Requirements
 * 
 * @param question Die aktuelle Frage
 * @param sources Gefundene Quellen
 * @param answerLength Antwortlänge
 * @param options Optionale Konfiguration (Filter, etc.)
 * @returns User-Message mit Frage + Sources + Requirements
 */
export function buildChatUserMessage(
  question: string,
  sources: RetrievedSource[],
  answerLength: AnswerLength,
  options?: {
    filters?: Record<string, unknown>
    facetDefs?: PromptFacetDef[]
    candidatesCount?: number
    usedInPrompt?: number
    /** Aufgeloeste Antwortregeln der Library: Vorrang-Zeile in den Requirements und woertliche Wiederholung am Ende. */
    antwortregeln?: string
    /** Zielsprache der AKTUELLEN Anfrage: wird als letzte Anweisung vor dem Ausgabeformat wiederholt. */
    targetLanguage?: TargetLanguage
    uiLocale?: string
  }
): ChatMessage {
  const context = buildContext(sources, undefined, options?.facetDefs)
  // Sprachwechsel-Befund 10.11.2026: die Anweisung in der System-Message allein
  // verliert gegen einen Verlauf in anderer Sprache — siehe sprachanweisung.ts.
  const sprache = options?.targetLanguage ? `${languageReminder(options.targetLanguage, options.uiLocale)}\n\n` : ''
  const style = styleInstruction(answerLength)
  const regeln = options?.antwortregeln?.trim()
  // Mit Regeln: EINE Formatvorgabe (die Regeln). Ohne: Stil/Laenge und die Markdown-Zeile wie bisher.
  const format = regeln
    ? `- ${ANTWORTREGELN_VORRANG}`
    : `- ${style}\n- ${STANDPUNKTE_ERINNERUNG}\n- Always respond in **Markdown format** with clear formatting (headings, lists, bold).`
  const wiederholung = regeln ? `\n\n${ANTWORTREGELN_WIEDERHOLUNG}\n${regeln}` : ''
  
  // D7: eine Nummer je Dokument — die Beschreibung nennt alle seine Textstellen
  const sourceDescriptions = beschreibeDokumente(dokumenteNummerieren(sources), getSourceDescription)
  
  // Create filter text for the prompt
  const filterParts = buildFacetFilterText(options?.filters, options?.facetDefs)
  const filterText = filterParts.length > 0
    ? `\n\nIMPORTANT: The answer refers only to documents that match the following filter criteria:\n${filterParts.map(p => `- ${p}`).join('\n')}\nPlease mention in your answer, if relevant, that it covers only the filtered documents (e.g., "In the documents from 2024" or "In the talks on Open Source").`
    : ''
  
  // Note about space constraints (only for chunk mode)
  const spaceConstraintNote = options?.candidatesCount && options?.usedInPrompt && options.usedInPrompt < options.candidatesCount
    ? `\n\nNote: Due to space constraints, only ${options.usedInPrompt} of ${options.candidatesCount} matching documents could be considered.`
    : ''
  
  const content = `Question:
${question}

Sources:
${context}

Requirements:
${format}
- Factually correct, without speculation.
- Cite the document numbers of the sources you used as [n] at the end of the statement they support.
- One number = one document; several passages of the same document share its number.
- IMPORTANT: Use only the numbers, NOT "Chunk X" and NOT "passage X".
- Example: "[1] [2] [5]".
- Available descriptions: ${sourceDescriptions}${filterText}${spaceConstraintNote}

${sprache}Output Format:
Always respond as a JSON object with exactly these four fields:
- "answer": Markdown-formatted text with reference numbers [1], [2], etc.
- "suggestedQuestions": Array with meaningful follow-up questions based on the context covered (preferably 7, at least 1; server normalizes to 7 for the UI)
- "usedReferences": Array of numbers containing the document numbers of all sources you actually used in your answer (e.g., [2, 4, 6, 7, 9, 17])
- "shortTitle": A short title for the question in two to four words, in the same language as your answer, no quotation marks, no trailing punctuation (e.g., "Heating without oil")

Example:
{
  "answer": "<your answer in Markdown, with document numbers like [1] [2]>",
  "suggestedQuestions": ["<follow-up question>", "<another follow-up question>"],
  "usedReferences": [1, 2],
  "shortTitle": "<two to four words>"
}
The texts in angle brackets are placeholders: replace them with your own content, in the answer language.

IMPORTANT: 
- References are added server-side, do not generate them in JSON.
- The "usedReferences" field must contain all numbers you cite as [n] in your answer.${wiederholung}`
  
  return {
    role: 'user',
    content
  }
}

/**
 * Erstellt vollständiges Messages-Array für Chat-Prompts
 * 
 * @param question Die aktuelle Frage
 * @param sources Gefundene Quellen
 * @param answerLength Antwortlänge
 * @param options Optionale Konfiguration (System-Prompt, History, Filter, etc.)
 * @returns Messages-Array mit system + history + user Messages
 */
export function buildChatMessages(
  question: string,
  sources: RetrievedSource[],
  answerLength: AnswerLength,
  options?: {
    targetLanguage?: TargetLanguage
    character?: Character | Character[]
    accessPerspective?: AccessPerspective | AccessPerspective[]
    socialContext?: SocialContext
    genderInclusive?: boolean
    chatHistory?: VerlaufsPaar[]
    filters?: Record<string, unknown>
    facetDefs?: PromptFacetDef[]
    uiLocale?: string
    candidatesCount?: number
    usedInPrompt?: number
    antwortregeln?: string
  }
): ChatMessage[] {
  const messages: ChatMessage[] = []

  // System-Message zuerst
  messages.push(buildSystemMessage({
    targetLanguage: options?.targetLanguage,
    character: options?.character,
    accessPerspective: options?.accessPerspective,
    socialContext: options?.socialContext,
    genderInclusive: options?.genderInclusive,
    uiLocale: options?.uiLocale,
    antwortregeln: options?.antwortregeln,
  }))
  
  // Chat-Historie als echte Messages
  if (options?.chatHistory && options.chatHistory.length > 0) {
    // Antworten in anderer Sprache gehen nicht im Wortlaut mit (sprachanweisung.ts)
    const verlauf = verlaufFuerSprache(options.chatHistory, options.targetLanguage ?? 'de', options.uiLocale)
    messages.push(...buildChatHistoryMessages(verlauf))
  }
  
  // Aktuelle User-Message mit Frage + Sources + Requirements
  messages.push(buildChatUserMessage(question, sources, answerLength, {
    filters: options?.filters,
    facetDefs: options?.facetDefs,
    candidatesCount: options?.candidatesCount,
    usedInPrompt: options?.usedInPrompt,
    antwortregeln: options?.antwortregeln,
    targetLanguage: options?.targetLanguage ?? 'de',
    uiLocale: options?.uiLocale,
  }))
  
  return messages
}

export function buildPrompt(
  question: string, 
  sources: RetrievedSource[], 
  answerLength: AnswerLength,
  options?: {
    targetLanguage?: TargetLanguage
    character?: Character | Character[]
    accessPerspective?: AccessPerspective | AccessPerspective[]
    socialContext?: SocialContext
    genderInclusive?: boolean
    chatHistory?: Array<{ question: string; answer: string }>
    filters?: Record<string, unknown>
    facetDefs?: PromptFacetDef[]
    uiLocale?: string
  }
): string {
  const context = buildContext(sources, undefined, options?.facetDefs)
  const style = styleInstruction(answerLength)
  
  // D7: eine Nummer je Dokument — die Beschreibung nennt alle seine Textstellen
  const sourceDescriptions = beschreibeDokumente(dokumenteNummerieren(sources), getSourceDescription)
  
  // Create system prompt components based on configuration
  const promptComponents = buildSystemPromptComponents(options)
  const { characterInstruction, accessPerspectiveInstruction, socialContextInstruction, genderInclusiveInstruction, languageInstruction } = promptComponents
  
  // Format chat history if available
  const chatHistoryText = options?.chatHistory && options.chatHistory.length > 0
    ? formatChatHistory(options.chatHistory)
    : ''
  
  // Create filter text for the prompt
  const filterParts = buildFacetFilterText(options?.filters, options?.facetDefs)
  const filterText = filterParts.length > 0
    ? `\n\nIMPORTANT: The answer refers only to documents that match the following filter criteria:\n${filterParts.map(p => `- ${p}`).join('\n')}\nPlease mention in your answer, if relevant, that this is a summary or analysis of the filtered documents (e.g., "Summary of documents from 2024" or "Analysis of talks on Open Source").`
    : ''
  
  // Build system prompt
  const systemParts: string[] = ['You are a precise assistant. Answer the question exclusively based on the provided sources.']
  // WICHTIG: languageInstruction muss im System-Prompt sein, damit die Sprache korrekt berücksichtigt wird
  if (languageInstruction) {
    systemParts.push(`\nLanguage Instructions:\n${languageInstruction}`)
  }
  if (characterInstruction) {
    systemParts.push(`\nUser Character Instructions:\n${characterInstruction}`)
  }
  if (accessPerspectiveInstruction) {
    systemParts.push(`\nUser Perspective Instructions:\n${accessPerspectiveInstruction}`)
  }
  if (socialContextInstruction) {
    systemParts.push(`\nSocial Context Instructions:\n${socialContextInstruction}`)
  }
  if (genderInclusiveInstruction) {
    systemParts.push(`\nGender Inclusive Instructions:\n${genderInclusiveInstruction}`)
  } 
  
  // Insert chat history before the current question if available
  const chatHistorySection = chatHistoryText 
    ? `\n\nPrevious conversation:\n${chatHistoryText}\n\n---\n\n`
    : ''
  
  return `${systemParts.join('')}

${chatHistorySection}Question:
${question}

Sources:
${context}

Requirements:
- ${style}
- Factually correct, without speculation.
- Always respond in **Markdown format** with clear formatting (headings, lists, bold).
- Cite the document numbers of the sources you used as [n] at the end of the statement they support.
- One number = one document; several passages of the same document share its number.
- IMPORTANT: Use only the numbers, NOT "Chunk X" and NOT "passage X".
- Example: "[1] [2] [5]".
- Available descriptions: ${sourceDescriptions}
${chatHistoryText ? '\n- Consider the previous conversation and build upon it if relevant.' : ''}
${filterText}

Output Format:
Always respond as a JSON object with exactly these four fields:
- "answer": Markdown-formatted text with reference numbers [1], [2], etc.
- "suggestedQuestions": Array with meaningful follow-up questions based on the context covered (preferably 7, at least 1; server normalizes to 7 for the UI)
- "usedReferences": Array of numbers containing the document numbers of all sources you actually used in your answer (e.g., [2, 4, 6, 7, 9, 17])
- "shortTitle": A short title for the question in two to four words, in the same language as your answer, no quotation marks, no trailing punctuation (e.g., "Heating without oil")

Example:
{
  "answer": "## Titel take question into account \\n\\nThe topics are covered...\\n\\n[1] [2]",
  "suggestedQuestions": [
    "How does X work?",
    "What are the prerequisites for Y?",
    ...
  ],
  "usedReferences": [1, 2],
  "shortTitle": "How X works"
}

IMPORTANT: 
- References are added server-side, do not generate them in JSON.
- The "usedReferences" field must contain all numbers you cite as [n] in your answer.`
}

/**
 * Erstellt System-Message für TOC-Prompts
 * 
 * @param options Konfiguration für Sprache, Character, Perspektive, etc.
 * @returns System-Message für TOC-Generierung
 */
export function buildTOCSystemMessage(options?: {
  targetLanguage?: TargetLanguage
  character?: Character | Character[]
  accessPerspective?: AccessPerspective | AccessPerspective[]
  socialContext?: SocialContext
  genderInclusive?: boolean
  uiLocale?: string
  /** Aufgelöste Antwortregeln der Library (Markdown), siehe antwortregeln.ts */
  antwortregeln?: string
}): ChatMessage {
  const promptComponents = buildSystemPromptComponents(options)
  const { characterInstruction, accessPerspectiveInstruction, socialContextInstruction, genderInclusiveInstruction, languageInstruction } = promptComponents

  const systemParts: string[] = ['You create a structured topic overview based on the provided sources. Analyze the content and identify the central topic areas.']

  // Auch die Themenübersicht beschreibt Inhalte — dieselben Regeln wie im Chat.
  if (options?.antwortregeln) {
    systemParts.push(`\n\n${ANTWORTREGELN_UEBERSCHRIFT}\n${options.antwortregeln}`)
  }
  
  if (languageInstruction) {
    systemParts.push(`\nLanguage Instructions:\n${languageInstruction}`)
  }
  if (characterInstruction) {
    systemParts.push(`\n${characterInstruction}`)
  }
  if (accessPerspectiveInstruction) {
    systemParts.push(`\n${accessPerspectiveInstruction}`)
  }
  if (socialContextInstruction) {
    systemParts.push(`\n${socialContextInstruction}`)
  }
  if (genderInclusiveInstruction) {
    systemParts.push(`\n${genderInclusiveInstruction}`)
  }
  
  return {
    role: 'system',
    content: systemParts.join('')
  }
}

/**
 * Erstellt User-Message für TOC-Prompts mit Task, Sources und Requirements
 * 
 * @param libraryId Eindeutige ID der Library
 * @param sources Gefundene Quellen
 * @param options Optionale Konfiguration (Filter, etc.)
 * @returns User-Message für TOC-Generierung
 */
export function buildTOCUserMessage(
  libraryId: string,
  sources: RetrievedSource[],
  options?: {
    filters?: Record<string, unknown>
    facetDefs?: PromptFacetDef[]
    /** Zielsprache der Uebersicht: wird NACH den Quellen wiederholt (siehe `tocLanguageReminder`). */
    targetLanguage?: TargetLanguage
    uiLocale?: string
  }
): ChatMessage {
  const context = buildContext(sources, undefined, options?.facetDefs)
  // Dieselbe Aufloesung wie in der System-Message — beide Stellen nennen dieselbe Sprache.
  const sprache = tocLanguageReminder(options?.targetLanguage, options?.uiLocale)

  // Create filter text for the prompt
  const filterParts = buildFacetFilterText(options?.filters, options?.facetDefs)
  
  // fileId-Filter (spezielle Behandlung für TOC)
  const fileIdFilter = options?.filters?.fileId
  if (fileIdFilter !== undefined && fileIdFilter !== null) {
    let fileIdValues: string[] = []
    if (Array.isArray(fileIdFilter)) {
      fileIdValues = fileIdFilter.map(v => String(v))
    } else if (typeof fileIdFilter === 'object' && '$in' in fileIdFilter && Array.isArray(fileIdFilter.$in)) {
      fileIdValues = (fileIdFilter.$in as unknown[]).map(v => String(v))
    } else {
      fileIdValues = [String(fileIdFilter)]
    }
    
    // Versuche Dokumentennamen aus sources zu extrahieren
    const docTitles = new Set<string>()
    for (const source of sources) {
      if (source.fileId && fileIdValues.includes(source.fileId)) {
        const title = source.fileName || source.fileId
        if (title) docTitles.add(title)
      }
    }
    
    if (docTitles.size > 0) {
      filterParts.push(`Document: ${Array.from(docTitles).join(', ')}`)
    } else if (fileIdValues.length > 0) {
      filterParts.push(`Document: ${fileIdValues.length} ${fileIdValues.length === 1 ? 'document' : 'documents'}`)
    }
  }
  
  const filterText = filterParts.length > 0
    ? `\n\nIMPORTANT: The topic overview refers only to documents that match the following filter criteria:\n${filterParts.map(p => `- ${p}`).join('\n')}\nPlease consider this when selecting and formulating topics.`
    : ''
  
  const content = `Task:
Create a structured topic overview (Table of Contents) based on the following sources.
Identify the central topic areas and formulate relevant questions for each topic that users might ask.

Sources:
${context}${filterText}

${sprache}

Output Format:
Respond EXCLUSIVELY as a JSON object with exactly this structure:

{
  "id": "${libraryId}",
  "title": "Short Title for Topic Overview considering filters (max. 100 characters)",
  "tagline": "Short, concise tagline (max. 50 characters)",
  "intro": "Context summary: Describe the central topic and scope of the selected sources in plain language (max. 300 characters). No structure explanation.",
  "topics": [
    {
      "id": "topic-1",
      "title": "Title of the first topic",
      "summary": "Brief summary of the topic (optional, max. 200 characters)",
      "questions": [
        {
          "id": "q-1-1",
          "text": "Formulate a concrete question about this topic"
        },
        {
          "id": "q-1-2",
          "text": "Another question about this topic"
        }
      ]
    },
    {
      "id": "topic-2",
      "title": "Title of the second topic",
      "summary": "Brief summary",
      "questions": [
        {
          "id": "q-2-1",
          "text": "Question about the second topic"
        }
      ]
    }
  ]
}

Requirements:
- Create 5-10 central topic areas (topics) that emerge from the sources
- Each topic should contain 4-7 relevant questions (questions)
- Questions should be concrete and answerable 
- Use unique IDs: "topic-1", "topic-2", etc. for topics and "q-1-1", "q-1-2", etc. for questions
- Each question object MUST contain only "id" and "text" (no intent, retriever, or other fields)
- The "summary" per topic is optional but recommended for better UX
- The "tagline" should be concise, e.g., "Seven central topic areas" or "Overview of the most important topics"
- The "intro" should explain how the topic overview can be used

Example Structure:
- If the sources deal with Open Source, AI, Sustainability, topics could be:
  - "Open Source & Society" with questions like "Why is Open Source more than technology?"
  - "Artificial Intelligence & Ethics" with questions like "How can AI promote common good?"
  - "Energy & Sustainability" with questions like "What role does software play for the climate?"

IMPORTANT:
- Respond ONLY as a JSON object, no Markdown, no code fences
- All strings must be valid JSON (correct escapes for quotation marks)
- The structure must be exactly followed
- IDs must be unique and follow the pattern`
  
  return {
    role: 'user',
    content
  }
}

/**
 * Erstellt vollständiges Messages-Array für TOC-Prompts
 * 
 * @param libraryId Eindeutige ID der Library
 * @param sources Gefundene Quellen
 * @param options Optionale Konfiguration (System-Prompt, Filter, etc.)
 * @returns Messages-Array mit system + user Messages
 */
export function buildTOCMessages(
  libraryId: string,
  sources: RetrievedSource[],
  options?: {
    targetLanguage?: TargetLanguage
    character?: Character | Character[]
    accessPerspective?: AccessPerspective | AccessPerspective[]
    socialContext?: SocialContext
    genderInclusive?: boolean
    filters?: Record<string, unknown>
    facetDefs?: PromptFacetDef[]
    uiLocale?: string
    antwortregeln?: string
  }
): ChatMessage[] {
  const messages: ChatMessage[] = []

  // System-Message zuerst
  messages.push(buildTOCSystemMessage({
    targetLanguage: options?.targetLanguage,
    character: options?.character,
    accessPerspective: options?.accessPerspective,
    socialContext: options?.socialContext,
    genderInclusive: options?.genderInclusive,
    uiLocale: options?.uiLocale,
    antwortregeln: options?.antwortregeln,
  }))
  
  // User-Message mit Task + Sources + Requirements
  messages.push(buildTOCUserMessage(libraryId, sources, {
    filters: options?.filters,
    facetDefs: options?.facetDefs,
    targetLanguage: options?.targetLanguage,
    uiLocale: options?.uiLocale,
  }))
  
  return messages
}

/**
 * Erstellt einen speziellen Prompt für die TOC-Generierung (Table of Contents).
 * Dieser Prompt fordert eine strukturierte StoryTopicsData-Struktur zurück.
 * 
 * @deprecated Verwende buildTOCMessages() für echtes Messages-Array
 * @param libraryId Eindeutige ID der Library (wird als id in StoryTopicsData verwendet)
 * @param sources Gefundene Quellen für die Themenübersicht
 * @param options Optionale Konfiguration für Sprache, Charakter, Kontext und Filter
 * @returns Prompt-String für LLM
 */
export function buildTOCPrompt(
  libraryId: string,
  sources: RetrievedSource[],
  options?: {
    targetLanguage?: TargetLanguage
    character?: Character | Character[]
    accessPerspective?: AccessPerspective | AccessPerspective[]
    socialContext?: SocialContext
    genderInclusive?: boolean
    filters?: Record<string, unknown>
    facetDefs?: PromptFacetDef[]
    uiLocale?: string
  }
): string {
  const context = buildContext(sources, undefined, options?.facetDefs)
  
  // Create system prompt components based on configuration
  const promptComponents = buildSystemPromptComponents(options)
  const { characterInstruction, accessPerspectiveInstruction, socialContextInstruction, genderInclusiveInstruction, languageInstruction } = promptComponents
  
  // Create filter text for the prompt
  const filterParts = buildFacetFilterText(options?.filters, options?.facetDefs)
  
  // fileId-Filter (spezielle Behandlung für TOC)
  const fileIdFilter = options?.filters?.fileId
  if (fileIdFilter !== undefined && fileIdFilter !== null) {
    let fileIdValues: string[] = []
    if (Array.isArray(fileIdFilter)) {
      fileIdValues = fileIdFilter.map(v => String(v))
    } else if (typeof fileIdFilter === 'object' && '$in' in fileIdFilter && Array.isArray(fileIdFilter.$in)) {
      fileIdValues = (fileIdFilter.$in as unknown[]).map(v => String(v))
    } else {
      fileIdValues = [String(fileIdFilter)]
    }
    
    // Versuche Dokumentennamen aus sources zu extrahieren
    const docTitles = new Set<string>()
    for (const source of sources) {
      if (source.fileId && fileIdValues.includes(source.fileId)) {
        // Verwende fileName oder fileId als Fallback
        const title = source.fileName || source.fileId
        if (title) docTitles.add(title)
      }
    }
    
    if (docTitles.size > 0) {
      filterParts.push(`Document: ${Array.from(docTitles).join(', ')}`)
    } else if (fileIdValues.length > 0) {
      // Fallback: Zeige Anzahl der Dokumente
      filterParts.push(`Document: ${fileIdValues.length} ${fileIdValues.length === 1 ? 'document' : 'documents'}`)
    }
  }
  
  const filterText = filterParts.length > 0
    ? `\n\nIMPORTANT: The topic overview refers only to documents that match the following filter criteria:\n${filterParts.map(p => `- ${p}`).join('\n')}\nPlease consider this when selecting and formulating topics.`
    : ''
  
  // Build system prompt
  const systemParts: string[] = ['You create a structured topic overview based on the provided sources. Analyze the content and identify the central topic areas.']
  // WICHTIG: languageInstruction muss im System-Prompt sein, damit die Sprache korrekt berücksichtigt wird
  if (languageInstruction) {
    systemParts.push(`\nLanguage Instructions:\n${languageInstruction}`)
  }
  if (characterInstruction) {
    systemParts.push(`\n${characterInstruction}`)
  }
  if (accessPerspectiveInstruction) {
    systemParts.push(`\n${accessPerspectiveInstruction}`)
  }
  if (socialContextInstruction) {
    systemParts.push(`\n${socialContextInstruction}`)
  }
  if (genderInclusiveInstruction) {
    systemParts.push(`\n${genderInclusiveInstruction}`)
  }
  
  return `${systemParts.join('')}

Task:
Create a structured topic overview (Table of Contents) based on the following sources.
Identify the central topic areas and formulate relevant questions for each topic that users might ask.

Sources:
${context}
${filterText}

Output Format:
Respond EXCLUSIVELY as a JSON object with exactly this structure:

{
  "id": "${libraryId}",
  "title": "Short Title for Topic Overview considering filters (max. 100 characters)",
  "tagline": "Short, concise tagline (max. 50 characters)",
  "intro": "Introductory text describing how the topic overview is structured and how it can be used (max. 300 characters)",
  "topics": [
    {
      "id": "topic-1",
      "title": "Title of the first topic",
      "summary": "Brief summary of the topic (optional, max. 200 characters)",
      "questions": [
        {
          "id": "q-1-1",
          "text": "Formulate a concrete question about this topic"
        },
        {
          "id": "q-1-2",
          "text": "Another question about this topic"
        }
      ]
    },
    {
      "id": "topic-2",
      "title": "Title of the second topic",
      "summary": "Brief summary",
      "questions": [
        {
          "id": "q-2-1",
          "text": "Question about the second topic"
        }
      ]
    }
  ]
}

Requirements:
- Create 5-10 central topic areas (topics) that emerge from the sources
- Each topic should contain 4-7 relevant questions (questions)
- Questions should be concrete and answerable 
- Use unique IDs: "topic-1", "topic-2", etc. for topics and "q-1-1", "q-1-2", etc. for questions
- Each question object MUST contain only "id" and "text" (no intent, retriever, or other fields)
- The "summary" per topic is optional but recommended for better UX
- The "tagline" should be concise, e.g., "Seven central topic areas" or "Overview of the most important topics"
- The "intro" should explain how the topic overview can be used

Example Structure:
- If the sources deal with Open Source, AI, Sustainability, topics could be:
  - "Open Source & Society" with questions like "Why is Open Source more than technology?"
  - "Artificial Intelligence & Ethics" with questions like "How can AI promote common good?"
  - "Energy & Sustainability" with questions like "What role does software play for the climate?"

IMPORTANT:
- Respond ONLY as a JSON object, no Markdown, no code fences
- All strings must be valid JSON (correct escapes for quotation marks)
- The structure must be exactly followed
- IDs must be unique and follow the pattern`
}


