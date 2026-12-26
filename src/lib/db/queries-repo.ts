/**
 * @fileoverview Queries Repository - Fassade fuer das Fragen-Log
 * 
 * @description
 * Welle P3: Die Abfragen liegen hinter `FragenSpeicher`
 * (`src/lib/repositories/queries-speicher.ts`), MongoDB oder SQL nach
 * `KS_DB_MODE`. Namen und Signaturen hier bleiben.
 * Repository for managing query logs. Handles CRUD operations for query logs,
 * supports retrieval step appending, partial updates, and query listing. Provides optimized
 * indexes for query retrieval by library, user, session, and chat. Supports both
 * authenticated and anonymous users.
 * 
 * @module chat
 * 
 * @exports
 * - insertQueryLog: Creates a new query log entry
 * - appendRetrievalStep: Appends a retrieval step to a query log
 * - updateQueryLogPartial: Updates query log fields partially
 * - getQueryLogById: Retrieves a query log by ID
 * - listRecentQueries: Lists recent queries with filtering
 * 
 * @usedIn
 * - src/app/api/chat: Chat API routes use repository
 * - src/lib/chat: Chat modules use repository for logging
 * - src/lib/logging/query-logger.ts: Query logger uses repository
 * 
 * @dependencies
 * - @/lib/repositories/queries-*: Umsetzungen MongoDB und SQL
 * - @/types/query-log: QueryLog type definitions
 * - crypto: UUID generation
 */

import 'server-only'
import crypto from 'crypto'
import type { QueryLog, QueryRetrievalStep } from '@/types/query-log'
import { createCacheHash } from '@/lib/chat/utils/cache-key-utils'
import { buildCacheHashParams } from '@/lib/chat/utils/cache-hash-builder'
import type { Library } from '@/types/library'
import { countMetaDocs, countMetaDocsByFilter } from '@/lib/repositories/index-meta-lesen'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { logFuerLeser } from './query-log-zugriff'
import { speicherOhnePersonen } from './queries-ohne-personen'
import { waehleUmsetzung, type UmsetzungFuer } from './umsetzung'
import { mongoFragen } from '@/lib/repositories/queries-mongo'
import { sqlFragen } from '@/lib/repositories/queries-sql'
import { webFragen } from '@/lib/repositories/queries-web'
import type { FragenBesitz, FragenSpeicher } from '@/lib/repositories/queries-speicher'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import type { IndexFilter } from '@/lib/repositories/index-filter'

/**
 * Umsetzung nach `KS_DB_MODE` (auch fuer `queries-popular`, `-verbrauch`,
 * `-verwaltung`); mit Library auch ueber ihre Web-Instanz (Welle H2).
 * Aufrufe nur mit `queryId` (Schritt anhaengen, Teil aendern) gehoeren zum
 * Fragen-Stellen, das fuer eine verbundene Library schon beim Anlegen scheitert.
 */
export async function fragenSpeicher(fuer?: UmsetzungFuer): Promise<FragenSpeicher> {
  // Personen aus den Trefferdaten gehen weder hinein noch hinaus (queries-ohne-personen.ts).
  return speicherOhnePersonen(await waehleUmsetzung<FragenSpeicher>({ mongodb: mongoFragen, postgres: sqlFragen, webInstanz: webFragen }, fuer))
}

function besitz(userEmail: string | undefined, sessionId: string | undefined): FragenBesitz | null {
  if (userEmail) return { userEmail }
  if (sessionId) return { sessionId }
  return null
}

/**
 * Input-Typ für insertQueryLog
 *
 * NOTE:
 * - `llmModel` gehört NICHT in den Root von QueryLog (Sicherheits-/Konsistenz-Regel),
 *   muss aber für die Cache-Hash-Berechnung bekannt sein und wird ausschließlich in `cacheParams` persistiert.
 */
interface InsertQueryLogInput
  extends Omit<QueryLog, 'createdAt' | 'status' | 'queryId' | 'cacheParams'>,
    Partial<Pick<QueryLog, 'queryId' | 'status'>> {
  llmModel?: string
  /** Aufgelöste Antwortregeln der Library (m2) — Teil des Cache-Hashes */
  antwortregeln?: string
  /** Labels und Wörterbuch der Facetten (m3) — Teil des Cache-Hashes */
  facettenKontext?: string
}

/**
 * Ermittelt die Anzahl der Dokumente in einer Library (GESAMT, ohne Filter)
 * 
 * @param library - Die Library (mit Config)
 * @returns Anzahl aller Dokumente in der Library (ohne Filter)
 */
export async function getDocumentCount(library: Library): Promise<number> {
  try {
    const ort = indexOrtFuer(library)
    // Zähle nur Meta-Dokumente (kind: 'meta') in der Collection
    return await countMetaDocs(ort)
  } catch (error) {
    // Bei Fehler: Logge und verwende 0 (Cache wird dann nicht invalidiert)
    console.error('[queries-repo] Fehler beim Ermitteln der Dokumentenanzahl:', error)
    return 0
  }
}

/**
 * Ermittelt die Anzahl der gefilterten Dokumente in einer Library
 * 
 * WICHTIG: Diese Funktion zählt nur die Dokumente, die den angegebenen Filtern entsprechen.
 * Sie wird für den Cache-Hash verwendet, um sicherzustellen, dass der Cache invalidiert wird,
 * wenn neue Dokumente hinzugefügt werden, die zu den Filtern passen.
 * 
 * @param library - Die Library (mit Config)
 * @param filter - Filter-Beschreibung (z.B. track einer der Werte ['Community track'])
 * @returns Anzahl der gefilterten Dokumente
 */
export async function getFilteredDocumentCount(
  library: Library,
  filter: IndexFilter
): Promise<number> {
  try {
    // Zähle gefilterte Meta-Dokumente (kind: 'meta')
    // Wenn kein Filter vorhanden ist, zähle alle Meta-Dokumente
    return await countMetaDocsByFilter(indexOrtFuer(library), filter)
  } catch (error) {
    // Bei Fehler: Logge und verwende 0 (Cache wird dann nicht invalidiert)
    console.error('[queries-repo] Fehler beim Ermitteln der gefilterten Dokumentenanzahl:', error)
    return 0
  }
}

export async function insertQueryLog(doc: InsertQueryLogInput): Promise<string> {
  const queryId = doc.queryId || crypto.randomUUID()
  
  // Validierung: Entweder userEmail ODER sessionId muss vorhanden sein
  if (!doc.userEmail && !doc.sessionId) {
    throw new Error('Entweder userEmail oder sessionId muss angegeben werden')
  }
  
  // Ermittle gefilterte Dokumentenanzahl für Cache-Hash
  // WICHTIG: Verwende gefilterte Anzahl, da die Filter Teil des Cache-Kontexts sind
  // Die gefilterte Anzahl wird verwendet, um den Cache zu invalidierten, wenn neue Dokumente hinzugefügt werden,
  // die zu den Filtern passen
  // Ermittle Library für korrekte Collection-Name-Konvertierung (falls documentCount nicht vorhanden)
  // Wenn documentCount bereits übergeben wurde (z.B. aus stream/route.ts), verwende diesen
  // Ansonsten lade Library und berechne documentCount (für korrekte Collection-Name-Konvertierung)
  let libraryForCache: Library | undefined = undefined
  const providedDocumentCount = (doc as { documentCount?: number }).documentCount
  
  if (providedDocumentCount === undefined) {
    // Lade Library für korrekte Collection-Name-Konvertierung
    const userEmail = doc.userEmail || doc.sessionId || ''
    const libraryContext = await loadLibraryChatContext(userEmail, doc.libraryId)
    if (libraryContext) {
      libraryForCache = libraryContext.library
    }
  }
  
  // Verwende zentrale Funktion für Cache-Hash-Berechnung
  const cacheHashParams = await buildCacheHashParams({
    libraryId: doc.libraryId,
    question: doc.question,
    queryType: doc.queryType,
    answerLength: doc.answerLength,
    targetLanguage: doc.targetLanguage,
    character: doc.character,
    accessPerspective: doc.accessPerspective,
    socialContext: doc.socialContext,
    genderInclusive: doc.genderInclusive,
    retriever: doc.retriever,
    facetsSelected: doc.facetsSelected,
    documentCount: providedDocumentCount,
    library: libraryForCache, // Verwende Library-Objekt für DocumentCount-Berechnung (falls documentCount nicht vorhanden)
    // WICHTIG: llmModel ist Teil des Cache-Kontexts (wird NICHT als Root-Feld gespeichert).
    // Damit Cache-Hash und Cache-Parameter konsistent sind, muss es bei der Berechnung hier bekannt sein.
    llmModel: doc.llmModel,
    antwortregeln: doc.antwortregeln,
    facettenKontext: doc.facettenKontext,
  })
  
  // Erstelle cacheParams-Objekt für einfaches Debugging (kann einfach kopiert werden)
  const cacheParams: import('@/types/query-log').CacheParams = {
    libraryId: cacheHashParams.libraryId,
    question: cacheHashParams.question,
    queryType: cacheHashParams.queryType || 'question',
    answerLength: cacheHashParams.answerLength as import('@/lib/chat/constants').AnswerLength | undefined,
    targetLanguage: cacheHashParams.targetLanguage as import('@/lib/chat/constants').TargetLanguage | undefined,
    character: cacheHashParams.character,
    accessPerspective: cacheHashParams.accessPerspective,
    socialContext: cacheHashParams.socialContext as import('@/lib/chat/constants').SocialContext | undefined,
    genderInclusive: cacheHashParams.genderInclusive,
    retriever: cacheHashParams.retriever as import('@/lib/chat/constants').Retriever | undefined,
    facetsSelected: cacheHashParams.facetsSelected,
    documentCount: cacheHashParams.documentCount,
    // Speichere llmModel nur als string; vermeide null/'' für saubere Debug-Ausgaben.
    llmModel: cacheHashParams.llmModel || undefined,
    antwortregeln: cacheHashParams.antwortregeln || undefined,
    facettenKontext: cacheHashParams.facettenKontext || undefined,
  }
  
  // Berechne cacheHash für schnelle Cache-Lookups
  const cacheHash = createCacheHash(cacheHashParams)
  
  const payload: QueryLog = {
    queryId,
    chatId: doc.chatId, // Fehlt bei der Themenuebersicht (D8)
    createdAt: new Date(),
    status: doc.status || 'pending',
    libraryId: doc.libraryId, // Bleibt in Root, da für Datenbank-Queries benötigt
    userEmail: doc.userEmail,
    sessionId: doc.sessionId,
    question: doc.question, // Bleibt in Root, da für Datenbank-Queries benötigt
    mode: doc.mode,
    // Cache-relevante Felder werden NICHT mehr in Root gespeichert (nur in cacheParams):
    // queryType, answerLength, retriever, targetLanguage, character, accessPerspective, socialContext, genderInclusive, facetsSelected
    filtersNormalized: doc.filtersNormalized,
    retrieval: Array.isArray(doc.retrieval) ? doc.retrieval : [],
    prompt: doc.prompt,
    answer: doc.answer,
    references: doc.references,
    suggestedQuestions: doc.suggestedQuestions,
    sources: doc.sources,
    timing: doc.timing,
    tokenUsage: doc.tokenUsage,
    error: doc.error,
    questionAnalysis: doc.questionAnalysis,
    storyTopicsData: doc.storyTopicsData, // Strukturierte Themenübersicht für TOC-Queries
    processingLogs: Array.isArray(doc.processingLogs) ? doc.processingLogs : undefined,
    cacheHash, // SHA-256 Hash für schnelle Cache-Lookups
    cacheParams, // Cache-Parameter zusammengefasst (für einfaches Debugging)
  }
  await (await fragenSpeicher({ libraryId: payload.libraryId })).anlegen(payload)
  return queryId
}

export async function appendRetrievalStep(queryId: string, step: QueryRetrievalStep): Promise<void> {
  await (await fragenSpeicher()).schrittAnhaengen(queryId, step)
}

export async function updateQueryLogPartial(queryId: string, updateFields: Partial<QueryLog>): Promise<void> {
  // queryId/createdAt nie überschreiben
  const rest: Partial<QueryLog> = { ...updateFields }
  delete (rest as Record<string, unknown>)['queryId']
  delete (rest as Record<string, unknown>)['createdAt']
  await (await fragenSpeicher()).teilweiseAendern(queryId, rest)
}

/**
 * Ein Log lesen. Eigene Logs (E-Mail bzw. anonyme Sitzung) wie bisher; die
 * Themenuebersicht (`toc`) ist innerhalb der Library fuer alle lesbar, weil
 * ihr Cache benutzeruebergreifend ist (D12a, Regel in `query-log-zugriff`).
 */
export async function getQueryLogById(args: { libraryId: string; queryId: string; userEmail?: string; sessionId?: string }): Promise<QueryLog | null> {
  if (!args.userEmail && !args.sessionId) {
    throw new Error('Entweder userEmail oder sessionId muss angegeben werden')
  }
  const log = await (await fragenSpeicher({ libraryId: args.libraryId })).lesen(args.libraryId, args.queryId)
  if (!log) return null
  return logFuerLeser(log, { userEmail: args.userEmail, sessionId: args.sessionId })
}


export async function listRecentQueries(args: { libraryId: string; userEmail?: string; sessionId?: string; chatId?: string; limit?: number }): Promise<Array<Pick<QueryLog, 'queryId' | 'chatId' | 'createdAt' | 'question' | 'shortTitle' | 'mode' | 'status' | 'queryType' | 'answer' | 'references' | 'suggestedQuestions' | 'answerLength' | 'retriever' | 'targetLanguage' | 'character' | 'accessPerspective' | 'socialContext' | 'genderInclusive' | 'facetsSelected' | 'cacheParams' | 'processingLogs'>>> {
  const lim = Math.max(1, Math.min(100, Number(args.limit ?? 20)))
  const wer = besitz(args.userEmail, args.sessionId)
  if (!wer) {
    throw new Error('Entweder userEmail oder sessionId muss angegeben werden')
  }
  // Wenn chatId angegeben, filtere danach; sonst filtere nach libraryId
  const ort = args.chatId ? { chatId: args.chatId } : { libraryId: args.libraryId }
  const rows = await (await fragenSpeicher({ libraryId: args.libraryId })).juengste(wer, ort, lim)
  // Erzwinge den erwarteten Teiltyp per Mapping, um Driver-Document zu eliminieren
  // Extrahiere Felder aus cacheParams, falls vorhanden (für neue Einträge)
  return rows.map(r => ({
    queryId: r.queryId,
    chatId: r.chatId,
    createdAt: r.createdAt,
    question: r.question,
    // D5: Kurztitel vom Sprachmodell; fehlt bei alten Eintraegen (Chronik nimmt dann die Heuristik).
    shortTitle: r.shortTitle,
    mode: r.mode,
    status: r.status,
    // Themenuebersicht ('toc') vs. Frage der Person — die Story-Chronik (D1)
    // laesst die Uebersicht weg, ohne jede Query einzeln nachzuladen.
    queryType: r.cacheParams?.queryType ?? r.queryType,
    answer: r.answer,
    references: r.references,
    suggestedQuestions: r.suggestedQuestions,
    // Verwende cacheParams, falls vorhanden (neue Einträge), sonst Root-Felder (alte Einträge für Rückwärtskompatibilität)
    answerLength: r.cacheParams?.answerLength ?? r.answerLength,
    retriever: r.cacheParams?.retriever ?? r.retriever,
    targetLanguage: r.cacheParams?.targetLanguage ?? r.targetLanguage,
    character: r.cacheParams?.character ?? r.character,
    accessPerspective: r.cacheParams?.accessPerspective ?? r.accessPerspective,
    socialContext: r.cacheParams?.socialContext ?? r.socialContext,
    genderInclusive: r.cacheParams?.genderInclusive ?? r.genderInclusive,
    facetsSelected: r.cacheParams?.facetsSelected ?? r.facetsSelected,
    // D6: Der Chat-Verlauf baut seine Nachrichten aus der Liste — ohne eine
    // zweite Anfrage je Frage (N+1 aus D1). cacheParams gehen mit.
    cacheParams: r.cacheParams,
    processingLogs: r.processingLogs,
  }))
}

/**
 * Löscht ein Query-Dokument
 * 
 * @param queryId Query-ID
 * @param userEmail E-Mail-Adresse des Benutzers (für Sicherheit)
 * @param sessionId Session-ID für anonyme Nutzer
 * @param libraryId Optional: Library-ID für Owner-Berechtigung (wenn gesetzt, wird nur libraryId geprüft, nicht userEmail/sessionId)
 * @returns true, wenn Query gelöscht wurde, false wenn nicht gefunden
 */
export async function deleteQueryLog(queryId: string, userEmail?: string, sessionId?: string, libraryId?: string): Promise<boolean> {
  // Wenn libraryId gesetzt ist (für Owner-Berechtigung), prüfe nur libraryId
  if (libraryId) return (await fragenSpeicher({ libraryId })).loeschen(queryId, { libraryId })
  // Normale Löschung: Prüfe userEmail oder sessionId
  const wer = besitz(userEmail, sessionId)
  if (!wer) {
    throw new Error('Entweder userEmail oder sessionId muss angegeben werden (oder libraryId für Owner-Berechtigung)')
  }
  return (await fragenSpeicher()).loeschen(queryId, wer)
}


/**
 * Sucht nach einer bestehenden Query mit spezifischer Frage und Kontext-Parametern
 * 
 * Verwendet Hash-basierte Suche für optimale Performance. Berechnet einen Hash aus
 * allen Cache-relevanten Parametern und sucht direkt nach diesem Hash in der Datenbank.
 * 
 * @param args Parameter für die Suche
 * @returns QueryLog mit Antwort, oder null wenn nicht gefunden
 */
export async function findQueryByQuestionAndContext(args: {
  libraryId: string
  userEmail?: string
  sessionId?: string
  question: string
  answerLength?: string // Optional: Antwortlänge-Parameter (Teil des Cache-Hashes)
  targetLanguage?: string
  character?: import('@/lib/chat/constants').Character[] // Array (kann leer sein)
  accessPerspective?: import('@/lib/chat/constants').AccessPerspective[] // Array (kann leer sein)
  socialContext?: string
  genderInclusive?: boolean
  retriever?: string
  queryType?: 'toc' | 'question' // Optional: Filter nach Query-Typ
  facetsSelected?: Record<string, unknown> // Optional: Filter nach Facetten
  llmModel?: string // Optional: LLM-Modell-ID (Teil des Cache-Hashes)
  antwortregeln?: string // Optional: aufgelöste Antwortregeln (Teil des Cache-Hashes, m2)
  facettenKontext?: string // Optional: Labels und Wörterbuch der Facetten (Teil des Cache-Hashes, m3)
  /**
   * Der bereits berechnete Cache-Hash des Aufrufers. Ist er da, wird GENAU damit gesucht und nicht
   * neu gerechnet (Befund 24.11.2026): Die Stream-Route rechnet ihren Hash mit der Sprache der
   * Oberfläche (`targetLanguage: 'global'` + `uiLocale`), diese Funktion kannte `uiLocale` nicht und
   * suchte mit 'global' — bei automatischer Sprache gab es deshalb NIE einen Treffer, jede Frage und
   * jede Themenübersicht der Startseite wurde neu berechnet.
   */
  cacheHash?: string
}): Promise<QueryLog | null> {
  if (args.cacheHash !== undefined) {
    if (args.cacheHash === '') throw new Error('[findQueryByQuestionAndContext] Leerer cacheHash übergeben')
    return (await fragenSpeicher({ libraryId: args.libraryId })).cacheTreffer(args.cacheHash, args.libraryId)
  }
  
  // NOTE: userEmail und sessionId werden nicht mehr für Cache-Suche verwendet
  // Cache ist benutzerübergreifend und basiert nur auf cacheHash + libraryId
  
  // Ermittle gefilterte Dokumentenanzahl für Cache-Hash
  // WICHTIG: Verwende gefilterte Anzahl, da die Filter Teil des Cache-Kontexts sind
  // Die gefilterte Anzahl wird verwendet, um den Cache zu invalidierten, wenn neue Dokumente hinzugefügt werden,
  // die zu den Filtern passen
  // WICHTIG: Lade Library, um korrekten Collection-Namen zu verwenden (konsistent mit Speichern)
  // Verwende userEmail oder sessionId für Library-Loading (falls vorhanden), sonst leere String
  const libraryContext = await loadLibraryChatContext(args.userEmail || args.sessionId || '', args.libraryId)
  if (!libraryContext) {
    console.error('[findQueryByQuestionAndContext] Library nicht gefunden:', args.libraryId)
    return null
  }
  
  // Verwende zentrale Funktion für Cache-Hash-Berechnung
  const cacheHashParams = await buildCacheHashParams({
    libraryId: args.libraryId,
    question: args.question,
    queryType: args.queryType,
    answerLength: args.answerLength,
    targetLanguage: args.targetLanguage,
    character: args.character,
    accessPerspective: args.accessPerspective,
    socialContext: args.socialContext,
    genderInclusive: args.genderInclusive,
    retriever: args.retriever,
    facetsSelected: args.facetsSelected,
    llmModel: args.llmModel,
    antwortregeln: args.antwortregeln,
    facettenKontext: args.facettenKontext,
    library: libraryContext.library, // Verwende Library-Objekt für DocumentCount-Berechnung
  })
  
  const cacheHash = createCacheHash(cacheHashParams)
  
  // Cache-Suche: Nur nach cacheHash + libraryId (benutzerübergreifend)
  // userEmail und sessionId werden nicht mehr für Cache-Suche verwendet
  // WICHTIG: Suche nur nach Einträgen mit answer oder storyTopicsData (unabhängig vom Status)
  // Suche nach der neuesten passenden Query (sortiert nach createdAt)
  return (await fragenSpeicher({ libraryId: args.libraryId })).cacheTreffer(cacheHash, args.libraryId)
}
