/**
 * @fileoverview Chat Streaming API Route - Server-Sent Events Endpoint for Chat
 * 
 * @description
 * POST endpoint for chat streaming using Server-Sent Events (SSE). Handles authentication,
 * question analysis, retriever selection, chat orchestration, and streaming response generation.
 * Supports both authenticated users and anonymous users (for public libraries). Manages chat
 * creation, query logging, and error handling.
 * 
 * @module chat
 * 
 * @exports
 * - POST: Chat streaming endpoint handler
 * 
 * @usedIn
 * - Next.js framework: Route handler for /api/chat/[libraryId]/stream
 * - src/components/library/chat: Chat components call this endpoint
 * 
 * @dependencies
 * - @clerk/nextjs/server: Authentication utilities
 * - @/lib/chat/loader: Library chat context loading
 * - @/lib/chat/orchestrator: Chat orchestration
 * - @/lib/chat/common/question-analyzer: Question analysis
 * - @/lib/db/chats-repo: Chat repository
 * - @/lib/logging/query-logger: Query logging
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@clerk/nextjs/server'
import * as z from 'zod'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { getLocale } from '@ks/i18n'
import { startQueryLog } from '@/lib/logging/query-logger'
import { updateQueryLogPartial, findQueryByQuestionAndContext } from '@/lib/db/queries-repo'
import { eigenesLogFuerCacheTreffer } from '@/lib/chat/cache-treffer-log'
import { buildCacheHashParams } from '@/lib/chat/utils/cache-hash-builder'
import { createCacheHash } from '@/lib/chat/utils/cache-key-utils'
import { loeseAntwortregelnAuf, waehleAntwortregeln } from '@/lib/chat/antwortregeln'
import { facettenKontextFuerCache } from '@/lib/chat/quellen-kontext'
import { appendRetrievalStep } from '@/lib/logging/query-logger'
import { runChatOrchestrated } from '@/lib/chat/orchestrator'
import { LlmProviderError } from '@/lib/chat/common/llm'
import { ersatzNachAusfall, waehleChatModell } from '@/lib/llm-models/chat-ausweich'
import type { QueryLog } from '@/types/query-log'
import { buildFilters } from '@/lib/chat/common/filters'
import { parseFacetDefs } from '@/lib/chat/dynamic-facets'
import { applyDraftExclusionToChunkFilter } from '@/lib/chat/publication-filter'
import { applyWebsiteExclusionToChunkFilter } from '@/lib/chat/website-ausschluss'
import { getCollectionNameForLibrary } from '@/lib/repositories/vector-repo'
import { decideRetrieverMode } from '@/lib/chat/common/retriever-decider'
import { createChat, touchChat, getChatById, updateChatTitle } from '@/lib/db/chats-repo'
import {
  ANSWER_LENGTH_ZOD_ENUM,
  TARGET_LANGUAGE_ZOD_ENUM,
  isValidTargetLanguage,
  isValidSocialContext,
  normalizeCharacterToArray,
  normalizeAccessPerspectiveToArray,
  parseCharacterFromUrlParam,
  parseAccessPerspectiveFromUrlParam,
  characterArrayToString,
  accessPerspectiveArrayToString,
  resolveTargetLanguage,
} from '@/lib/chat/constants'
import type { ChatProcessingStep } from '@/types/chat-processing'
import { formatSSE } from '@/types/chat-processing'
import { explorerGate } from '@ks/module-explorer'
import { mitDokumentNummer } from '@ks/util'

const chatRequestSchema = z.object({
  message: z.string().min(1).max(4000),
  answerLength: ANSWER_LENGTH_ZOD_ENUM.default('mittel'),
  chatHistory: z.array(z.object({
    question: z.string(),
    answer: z.string(),
    // Sprache, in der diese Antwort verlangt war — Antworten in anderer Sprache
    // gehen nicht im Wortlaut in den Prompt (sprachanweisung.ts).
    targetLanguage: TARGET_LANGUAGE_ZOD_ENUM.optional(),
  })).optional(),
  chatId: z.string().optional(),
  asTOC: z.boolean().optional(), // Optional: Antwort als Themenübersicht formatieren
  /** true = Mongo-Query-Cache ignorieren (z. B. „TOC neu berechnen“) */
  skipQueryCache: z.boolean().optional(),
})

/**
 * Route Segment Config: Maximale Ausführungsdauer für diesen Route Handler
 * 
 * Standard in Next.js: 10s (Development), 60s (Production)
 * Für LLM-Chat-Requests benötigen wir mehr Zeit (bis zu 4 Minuten)
 */
export const maxDuration = 240 // 240 Sekunden (4 Minuten)

/**
 * SSE-Streaming-Endpoint für Chat-Verarbeitung mit Status-Updates
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ libraryId: string }> }
) {
  // Site-Gate (Modul-Landkarte §3): Ist `explorer` fuer diese Site
  // nicht aktiv, antwortet die Route mit 404.
  const gated = explorerGate(request)
  if (gated) return gated

  const { libraryId } = await params

  // Regelsatz der Website-Sektion (Owner 09.11.2026): `?rules=<name>` waehlt einen
  // benannten Regelsatz statt `antwortregeln`. Ein unbekannter Name ist ein 400 VOR
  // dem Stream — die Sektion nennt etwas, das die Library nicht hat (no-silent-fallbacks).
  const regelsatzParam = new URL(request.url).searchParams.get('rules')
  const regelsatz = regelsatzParam && regelsatzParam.trim() ? regelsatzParam.trim() : undefined
  if (regelsatz) {
    const vorab = await loadLibraryChatContext((await currentUser())?.emailAddresses?.[0]?.emailAddress || '', libraryId)
    if (!vorab) return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
    try {
      waehleAntwortregeln(vorab.chat, regelsatz)
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 })
    }
  }

  // Erstelle einen ReadableStream für SSE
  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder()
      
      // Sammle alle Processing-Steps für persistierung
      const collectedSteps: ChatProcessingStep[] = []
      
      // queryId wird später gesetzt, muss aber im catch-Block verfügbar sein
      let queryId: string | undefined = undefined
      
      // Flag um zu prüfen, ob der Stream noch aktiv ist
      let isStreamActive = true
      
      function send(status: ChatProcessingStep) {
        // Prüfe, ob der Stream noch aktiv ist, bevor gesendet wird
        if (!isStreamActive) {
          return
        }
        
        try {
        // Sammle alle Steps (außer complete und error, die werden separat behandelt)
        if (status.type !== 'complete' && status.type !== 'error') {
          collectedSteps.push(status)
        }
        controller.enqueue(encoder.encode(formatSSE(status)))
        } catch (error) {
          // Wenn der Controller bereits geschlossen ist, ignoriere den Fehler
          // und markiere den Stream als inaktiv
          if (error instanceof TypeError && error.message.includes('closed')) {
            isStreamActive = false
            return
          }
          // Andere Fehler weiterwerfen
          throw error
        }
      }

      try {
        // Auth prüfen
        const { userId } = await auth()
        const user = await currentUser()
        const userEmail = user?.emailAddresses?.[0]?.emailAddress || ''

        // Session-ID aus Header lesen (für anonyme Nutzer)
        const sessionIdHeader = request.headers.get('x-session-id') || request.headers.get('X-Session-ID')
        const sessionId = sessionIdHeader || undefined

        // Library-Context laden (unterstützt auch öffentliche Libraries ohne Email)
        const ctx = await loadLibraryChatContext(userEmail || '', libraryId)
        if (!ctx) {
          send({ type: 'error', error: 'Bibliothek nicht gefunden' })
          controller.close()
          isStreamActive = false
          return
        }

        // Zugriff: wenn nicht public, Auth erforderlich
        if (!ctx.library.config?.publicPublishing?.isPublic && !userId) {
          send({ type: 'error', error: 'Nicht authentifiziert' })
          controller.close()
          isStreamActive = false
          return
        }

        // Für anonyme Nutzer: Session-ID muss vorhanden sein
        if (!userEmail && !sessionId) {
          send({ type: 'error', error: 'Session-ID erforderlich für anonyme Nutzer' })
          controller.close()
          isStreamActive = false
          return
        }

        // Body validieren
        const json = await request.json().catch(() => ({}))
        const body = chatRequestSchema.safeParse(json)
        if (!body.success) {
          send({ type: 'error', error: 'Ungültige Anfrage' })
          controller.close()
          isStreamActive = false
          return
        }

        const { message, answerLength, chatHistory, chatId: bodyChatId, asTOC, skipQueryCache } = body.data

        // Query-Parameter parsen
        const parsedUrl = new URL(request.url)
        const chatIdParam = parsedUrl.searchParams.get('chatId')
        const chatId = bodyChatId || chatIdParam || null

        // Extrahiere nur Facetten-Filter (nicht Chat-Konfiguration)
        const facetDefs = parseFacetDefs(ctx.library)
        const facetsSelected: Record<string, unknown> = {}
        const facetMetaKeys = new Set(facetDefs.map(d => d.metaKey))
        
        // Nur Parameter, die tatsächlich Facetten sind (inkl. shortTitle)
        parsedUrl.searchParams.forEach((v, k) => {
          // Überspringe Chat-Konfigurations-Parameter
          if (['retriever', 'targetLanguage', 'character', 'socialContext', 'genderInclusive', 'chatId', 'llmModel', 'rules'].includes(k)) {
            return
          }
          // Facetten-Parameter ODER shortTitle übernehmen
          if (facetMetaKeys.has(k) || k === 'shortTitle') {
            if (!facetsSelected[k]) facetsSelected[k] = [] as unknown[]
            ;(facetsSelected[k] as unknown[]).push(v)
          }
        })
        
        // Erstelle Kopie von facetsSelected für Cache (behält shortTitle)
        const facetsSelectedForCache = { ...facetsSelected }
        
        // Mappe shortTitle zu fileIds über MongoDB Vector Search (kind: 'meta')
        // WICHTIG: facetsSelected wird für MongoDB modifiziert, aber facetsSelectedForCache behält shortTitle für Cache
        if (facetsSelected.shortTitle && Array.isArray(facetsSelected.shortTitle) && facetsSelected.shortTitle.length > 0) {
          const { getCollectionNameForLibrary, getCollectionOnly } = await import('@/lib/repositories/vector-repo')
          const libraryKey = getCollectionNameForLibrary(ctx.library)
          const col = await getCollectionOnly(libraryKey)
          
          const shortTitles = facetsSelected.shortTitle as string[]
          // Exakte Suche nach shortTitle in Meta-Dokumenten (kind: 'meta')
          const docs = await col.find(
            { kind: 'meta', 'docMetaJson.shortTitle': { $in: shortTitles } },
            { projection: { fileId: 1, 'docMetaJson.shortTitle': 1, _id: 0 } }
          ).toArray()
          
          const fileIds = docs
            .map(d => typeof d.fileId === 'string' ? d.fileId : null)
            .filter((id): id is string => !!id)
          
          if (fileIds.length > 0) {
            // Ersetze shortTitle durch fileId für MongoDB Vector Search (nur in facetsSelected, nicht in facetsSelectedForCache)
            delete facetsSelected.shortTitle
            facetsSelected.fileId = fileIds
            // Setze auch in URL-Parametern für buildFilters
            parsedUrl.searchParams.delete('shortTitle')
            fileIds.forEach(fileId => parsedUrl.searchParams.append('fileId', fileId))
          } else {
            // Keine Dokumente gefunden, entferne shortTitle-Filter
            console.warn('[Stream] Keine Dokumente mit shortTitle gefunden:', { shortTitles })
            delete facetsSelected.shortTitle
            delete facetsSelectedForCache.shortTitle
            parsedUrl.searchParams.delete('shortTitle')
          }
        }

        // Schritt 1: TOC-Query bestimmen
        // Prüfe ZUERST, ob es eine TOC-Query ist (explizite TOC-Frage ODER asTOC Flag)
        const { TOC_QUESTION } = await import('@/lib/chat/constants')
        const isTOCQuery = message.trim() === TOC_QUESTION.trim() || (asTOC === true)
        
        const retrieverParamRaw = (parsedUrl.searchParams.get('retriever') || '').toLowerCase()
        // Bestimme expliziten Retriever: nur wenn nicht leer und nicht 'auto'
        const explicitRetrieverValue: 'summary' | 'chunk' | null = 
          retrieverParamRaw === 'summary' || retrieverParamRaw === 'doc'
            ? 'summary'
            : retrieverParamRaw === 'chunk'
            ? 'chunk'
            : null // 'auto' oder leer → null (automatische Entscheidung)
        
        // Verwende Library-spezifischen API-Key, falls vorhanden
        const libraryApiKey = ctx.library.config?.publicPublishing?.apiKey
        
        // Schritt 1: Chat-Verwaltung
        // D8 (Sitzungsstart): Die Themenuebersicht eroeffnet KEINE Sitzung und
        // haengt an keiner — ihr Query-Log steht ohne `chatId`. Erst die erste
        // Frage der Person legt den Chat an (Plan `story-dreiteilung-fragenchronik`,
        // Figma Schritt 1: „Deine erste Frage eroeffnet eine neue Sitzung").
        let activeChatId: string | undefined
        // D6: Hat diese Frage die Sitzung neu angelegt, wird nach der Antwort der
        // Kurztitel des Sprachmodells (D5) zum Sitzungstitel.
        let sitzungstitelAusDieserFrage = false
        if (isTOCQuery) {
          activeChatId = undefined
        } else if (!chatId) {
          // Chat-Title direkt aus Frage generieren (erste 60 Zeichen)
          const chatTitle = message.slice(0, 60)
          // Verwende userEmail oder sessionId für Chat-Erstellung
          activeChatId = await createChat(libraryId, userEmail || sessionId || '', chatTitle)
          sitzungstitelAusDieserFrage = true
        } else {
          // WICHTIG: Für anonyme Nutzer muss sessionId vorhanden sein, sonst kann Chat nicht gefunden werden
          const userEmailOrSessionId = userEmail || sessionId
          if (!userEmailOrSessionId) {
            console.warn('[stream] Chat-ID vorhanden, aber weder userEmail noch sessionId - erstelle neuen Chat:', {
              chatId,
              hasUserEmail: !!userEmail,
              hasSessionId: !!sessionId,
              userId: userId || null,
            })
            // Erstelle neuen Chat statt Fehler
            const chatTitle = message.slice(0, 60)
            activeChatId = await createChat(libraryId, userEmail || sessionId || '', chatTitle)
            sitzungstitelAusDieserFrage = true
          } else {
            const existingChat = await getChatById(chatId, userEmailOrSessionId)
            if (!existingChat) {
              console.warn('[stream] Chat nicht gefunden - erstelle neuen Chat:', {
                chatId,
                userEmail: userEmail || null,
                sessionId: sessionId || null,
                userEmailOrSessionId,
                isEmail: userEmailOrSessionId.includes('@'),
              })
              // Erstelle neuen Chat statt Fehler
              const chatTitle = message.slice(0, 60)
              activeChatId = await createChat(libraryId, userEmailOrSessionId, chatTitle)
              sitzungstitelAusDieserFrage = true
            } else {
              // Chat gefunden, verwende ihn
              activeChatId = chatId
              await touchChat(chatId)
            }
          }
        }

        // Ermittle UI-Locale für 'global' targetLanguage Konvertierung (früh, damit es überall verfügbar ist)
        const acceptLanguage = request.headers.get('accept-language') || undefined
        const cookieLocale = request.cookies.get('locale')?.value
        const uiLocale = getLocale(undefined, cookieLocale, acceptLanguage)
        
        // Chat-Config bestimmen
        const targetLanguageParam = parsedUrl.searchParams.get('targetLanguage')
        const characterParam = parsedUrl.searchParams.get('character')
        const accessPerspectiveParam = parsedUrl.searchParams.get('accessPerspective')
        const socialContextParam = parsedUrl.searchParams.get('socialContext')
        const genderInclusiveParam = parsedUrl.searchParams.get('genderInclusive')
        // Ausweich-Modell (01.12.2026): Ein in der Liste abgeschaltetes Modell wird VOR dem
        // Cache-Hash durch die Vorgabe ersetzt — geloggt und am Schritt `llm_start` gemeldet.
        const llmModelGewuenscht = parsedUrl.searchParams.get('llmModel')?.trim() || null
        const modellWahl = llmModelGewuenscht ? await waehleChatModell(llmModelGewuenscht) : null
        const llmModelParam = modellWahl ? modellWahl.modell : null
        const llmTemperatureParam = parsedUrl.searchParams.get('llmTemperature')

        // Cache-/Log-Helper: konsistent normalisieren (keine null/'' Werte)
        const llmModelForCache =
          typeof llmModelParam === 'string' && llmModelParam.trim().length > 0
            ? llmModelParam.trim()
            : undefined
        
        // Parse character Parameter aus URL (komma-separierter String → Character[] Array)
        const effectiveCharacter = parseCharacterFromUrlParam(characterParam)
        // Parse accessPerspective Parameter aus URL (komma-separierter String → AccessPerspective[] Array)
        const effectiveAccessPerspective = parseAccessPerspectiveFromUrlParam(accessPerspectiveParam)
        
        const effectiveTargetLanguage = isValidTargetLanguage(targetLanguageParam)
          ? targetLanguageParam
          : ctx.chat.targetLanguage
        
        const effectiveChatConfig = {
          ...ctx.chat,
          // Regelsatz der Website-Sektion (`?rules=<name>`, oben geprüft): der Orchestrator
          // liest `chatConfig.antwortregeln` — hier steht deshalb der gewählte Text.
          antwortregeln: waehleAntwortregeln(ctx.chat, regelsatz),
          targetLanguage: effectiveTargetLanguage,
          character: effectiveCharacter ?? normalizeCharacterToArray(ctx.chat.character),
          accessPerspective: effectiveAccessPerspective ?? normalizeAccessPerspectiveToArray(ctx.chat.accessPerspective),
          socialContext: isValidSocialContext(socialContextParam)
            ? socialContextParam
            : ctx.chat.socialContext,
          genderInclusive: genderInclusiveParam === 'true' 
            ? true 
            : genderInclusiveParam === 'false'
            ? false
            : ctx.chat.genderInclusive ?? false,
        }

        // Antwortregeln (m2) einmal auflösen: gehen in den Cache-Hash (geänderte
        // Regeln = andere Antwort) und über chatConfig in den Prompt. Mit `?rules=<name>`
        // gilt der benannte Regelsatz der Library (oben geprüft, hier nicht mehr werfend).
        const antwortregelnAufgeloest = loeseAntwortregelnAuf(effectiveChatConfig.antwortregeln, facetDefs)
        // Labels und Wörterbuch bestimmen den Quellen-Header (m3) — ebenfalls Cache-Kontext.
        const facettenKontext = facettenKontextFuerCache(facetDefs)

        console.log('[Chat API] effectiveChatConfig bestimmt:', {
          targetLanguageParam,
          effectiveTargetLanguage,
          ctxChatTargetLanguage: ctx.chat.targetLanguage,
          isValidTargetLanguage: isValidTargetLanguage(targetLanguageParam),
          effectiveChatConfigTargetLanguage: effectiveChatConfig.targetLanguage,
          uiLocale,
        })

        // Konvertiere 'global' targetLanguage zur tatsächlichen Sprache für Query-Log
        // WICHTIG: Query-Log muss die tatsächliche Sprache enthalten, nicht 'global'
        // (vor dem Cache-Check, weil auch ein Cache-Treffer ein eigenes Log bekommt, D12b)
        const effectiveTargetLanguageForLog = effectiveChatConfig.targetLanguage === 'global' && uiLocale
          ? resolveTargetLanguage('global', uiLocale)
          : effectiveChatConfig.targetLanguage

        // Schritt 1.5: Cache-Check für bestehende Query
        // Prüfe, ob bereits eine identische Query mit Antwort existiert
        // Verwendet Hash-basierte Suche für optimale Performance
        // Dies gilt sowohl für TOC-Queries als auch für normale Fragen (gleiche Logik)
        // WICHTIG: Für konsistenten Cache-Hash müssen wir den Retriever vor dem Cache-Check bestimmen,
        // da beim Speichern auch der automatisch entschiedene Retriever verwendet wird.
        // Variablen außerhalb des try-Blocks deklarieren, damit sie später verfügbar sind
        let cacheHashForLog: string | undefined = undefined
        let documentCount: number | undefined = undefined
        let retrieverForCache: string | undefined = undefined
        
        try {
          // Schritt 1: Filter aufbauen (für Retriever-Entscheidung benötigt)
          // Verwende temporären Retriever für Filter-Aufbau (wird später überschrieben)
          const tempRetrieverForFilters: 'chunk' | 'summary' | 'chunkSummary' = explicitRetrieverValue 
            ? explicitRetrieverValue 
            : (isTOCQuery ? 'summary' : 'chunk')
          const built = buildFilters(parsedUrl, ctx.library, userEmail || '', libraryId, tempRetrieverForFilters)

          // Doc-Publication: Drafts aus dem RAG-Filter ausschliessen (siehe
          // applyDraftExclusionToChunkFilter). Owner/Mod sehen alles, andere
          // bekommen Drafts auch nicht als Quelle ins Chat zitiert.
          await applyDraftExclusionToChunkFilter(
            built.mongo as Record<string, unknown>,
            getCollectionNameForLibrary(ctx.library),
            libraryId,
            userEmail || null,
          )
          // Erzeugte Webseiten sind keine Quelle — fuer alle Fragenden (website-ausschluss.ts).
          await applyWebsiteExclusionToChunkFilter(built.mongo as Record<string, unknown>, getCollectionNameForLibrary(ctx.library), libraryId)

          // Schritt 2: Retriever-Modus automatisch entscheiden (für Cache-Hash benötigt)
          const retrieverDecision = await decideRetrieverMode({
            libraryId,
            userEmail: userEmail || '',
            filter: built.mongo,
            isTOCQuery,
            explicitRetriever: explicitRetrieverValue,
          })
          
          // Konvertiere chunkSummary zu 'chunk' für Cache-Hash (konsistent mit Speichern)
          const effectiveRetrieverForCache: 'chunk' | 'summary' = retrieverDecision.mode === 'chunkSummary' 
            ? 'chunk' 
            : retrieverDecision.mode === 'summary'
            ? 'summary'
            : 'chunk'
          
          // Verwende expliziten Retriever-Wert, falls vorhanden, sonst automatisch entschiedenen
          retrieverForCache = explicitRetrieverValue || effectiveRetrieverForCache
          
          // Verwende zentrale Funktion für Cache-Hash-Berechnung
          // uiLocale wurde bereits oben definiert
          const cacheHashParamsForLog = await buildCacheHashParams({
            libraryId,
            question: message,
            queryType: isTOCQuery ? 'toc' : 'question',
            answerLength,
            targetLanguage: effectiveChatConfig.targetLanguage,
            character: effectiveChatConfig.character,
            accessPerspective: effectiveChatConfig.accessPerspective,
            socialContext: effectiveChatConfig.socialContext,
            genderInclusive: effectiveChatConfig.genderInclusive,
            retriever: retrieverForCache,
            facetsSelected: facetsSelectedForCache,
            library: ctx.library, // Verwende Library-Objekt für DocumentCount-Berechnung
            uiLocale: uiLocale, // UI-Locale für 'global' targetLanguage Konvertierung
            llmModel: llmModelForCache,
            antwortregeln: antwortregelnAufgeloest, facettenKontext,
          })

          documentCount = cacheHashParamsForLog.documentCount
          
          cacheHashForLog = createCacheHash(cacheHashParamsForLog)
          
          // Sende Cache-Check-Step (Start) mit Debug-Informationen
          send({
            type: 'cache_check',
            parameters: {
              targetLanguage: effectiveChatConfig.targetLanguage,
              character: characterArrayToString(effectiveChatConfig.character),
              accessPerspective: accessPerspectiveArrayToString(effectiveChatConfig.accessPerspective),
              socialContext: effectiveChatConfig.socialContext,
              filters: facetsSelectedForCache,
              ...(llmModelForCache ? { llmModel: llmModelForCache } : {}),
            },
            cacheHash: cacheHashForLog,
            documentCount,
          })
          
          // Hash-basierte Cache-Suche — mit GENAU dem Hash von oben (`cacheHash`), nicht neu gerechnet:
          // Die Neuberechnung kannte `uiLocale` nicht und fand bei Sprache 'global' nie etwas (24.11.2026).
          // skipQueryCache: Client verlangt echte Neuberechnung (TOC reload), nicht den Mongo-Treffer
          const cachedQuery =
            skipQueryCache === true
              ? null
              : await findQueryByQuestionAndContext({
                  libraryId,
                  userEmail: userEmail || undefined,
                  sessionId: sessionId || undefined,
                  question: message.trim(),
                  queryType: isTOCQuery ? 'toc' : 'question',
                  answerLength,
                  targetLanguage: effectiveChatConfig.targetLanguage,
                  character: effectiveChatConfig.character,
                  accessPerspective: effectiveChatConfig.accessPerspective,
                  socialContext: effectiveChatConfig.socialContext,
                  genderInclusive: effectiveChatConfig.genderInclusive,
                  retriever: retrieverForCache,
                  facetsSelected: Object.keys(facetsSelectedForCache).length > 0 ? facetsSelectedForCache : undefined,
                  llmModel: llmModelForCache,
                  antwortregeln: antwortregelnAufgeloest, facettenKontext,
                  cacheHash: cacheHashForLog,
                })

          // Wenn Cache gefunden wurde und Antwort vorhanden ist
          if (cachedQuery && ((cachedQuery.answer && cachedQuery.answer.trim().length > 0) || cachedQuery.storyTopicsData)) {
            // Sammle Cache-Check-Steps für Logs (auch wenn Cache gefunden wurde)
            const cacheSchritte = (fuerQueryId: string): ChatProcessingStep[] => [
              {
                type: 'cache_check',
                parameters: {
                  targetLanguage: effectiveChatConfig.targetLanguage,
                  character: characterArrayToString(effectiveChatConfig.character),
                  accessPerspective: accessPerspectiveArrayToString(effectiveChatConfig.accessPerspective),
                  socialContext: effectiveChatConfig.socialContext,
                  filters: facetsSelected,
                  ...(llmModelForCache ? { llmModel: llmModelForCache } : {}),
                },
                cacheHash: cacheHashForLog,
                documentCount,
              },
              {
                type: 'cache_check_complete',
                found: true,
                queryId: fuerQueryId,
                cacheHash: cacheHashForLog,
                documentCount,
                cachedQueryId: cachedQuery.queryId,
              },
            ]

            // Kennung fuer den Client: Die Themenuebersicht nimmt die des Treffers
            // (kein eigenes Log, D8; fuer alle lesbar, D12a). Eine Frage bekommt ein
            // eigenes Log in der Sitzung der Person (D12b) — sonst fehlt sie nach dem
            // Neuladen im Verlauf, und `?q=`, Konfig-Anzeige, Protokoll und Debug
            // laufen auf die fremde Kennung (404).
            let finalQueryId = cachedQuery.queryId || `cached-${Date.now()}`
            if (!isTOCQuery) {
              finalQueryId = await eigenesLogFuerCacheTreffer({
                rahmen: {
                  libraryId,
                  chatId: activeChatId,
                  userEmail: userEmail || undefined,
                  sessionId: sessionId || undefined,
                  question: message,
                  mode: retrieverForCache === 'summary' ? 'summaries' : 'chunks',
                  answerLength,
                  retriever: retrieverForCache === 'summary' ? 'summary' : 'chunk',
                  targetLanguage: effectiveTargetLanguageForLog,
                  character: effectiveChatConfig.character,
                  accessPerspective: effectiveChatConfig.accessPerspective,
                  socialContext: effectiveChatConfig.socialContext,
                  genderInclusive: effectiveChatConfig.genderInclusive,
                  facetsSelected: facetsSelectedForCache,
                  filtersNormalized: { ...built.normalized },
                  documentCount,
                  llmModel: llmModelForCache,
                  antwortregeln: antwortregelnAufgeloest, facettenKontext,
                },
                treffer: cachedQuery,
                cacheHash: cacheHashForLog,
                documentCount,
                protokoll: cacheSchritte,
              })
            }
            queryId = finalQueryId
            const cacheSteps = cacheSchritte(finalQueryId)

            // Sende Cache-Check-Complete-Step (gefunden) mit Debug-Informationen
            send(cacheSteps[1])
            
            // Speichere Cache-Check-Step auch im retrieval Array (für Debug-Zwecke)
            if (cachedQuery.queryId) {
              const cacheCheckStep = {
                indexName: '',
                namespace: '',
                stage: 'cache_check' as const,
                level: 'question' as const,
                cacheHash: cacheHashForLog,
                documentCount,
                cacheFound: true,
                cachedQueryId: cachedQuery.queryId,
                startedAt: new Date(),
                endedAt: new Date(),
                timingMs: 0,
              }
              await appendRetrievalStep(cachedQuery.queryId, cacheCheckStep)
            }
            
            // Sende sofort als complete-Step mit Cache-Daten
            // WICHTIG: storyTopicsData muss explizit gesetzt werden (auch wenn undefined, damit Frontend es erkennt)
            const completeStep: ChatProcessingStep & { storyTopicsData?: import('@/types/story-topics').StoryTopicsData } = {
              type: 'complete',
              answer: cachedQuery.answer || '',
              // Alte Logs tragen kein docNumber — die Anzeigenummer wird beim Ausliefern gesetzt.
              references: mitDokumentNummer(cachedQuery.references || []),
              suggestedQuestions: cachedQuery.suggestedQuestions || [],
              queryId: finalQueryId,
              ...(activeChatId ? { chatId: activeChatId } : {}),
              // D5: Kurztitel aus dem Log; alte Eintraege haben keinen.
              ...(cachedQuery.shortTitle ? { shortTitle: cachedQuery.shortTitle } : {}),
            }
            if (activeChatId && sitzungstitelAusDieserFrage && cachedQuery.shortTitle) {
              await updateChatTitle(activeChatId, cachedQuery.shortTitle)
            }
            // Setze storyTopicsData explizit, auch wenn es undefined ist (damit Frontend es erkennt)
            if (cachedQuery.storyTopicsData !== undefined && cachedQuery.storyTopicsData !== null) {
              completeStep.storyTopicsData = cachedQuery.storyTopicsData
              console.log('[stream/route] storyTopicsData wird gesendet:', {
                hasStoryTopicsData: true,
                title: cachedQuery.storyTopicsData?.title,
                topicsCount: cachedQuery.storyTopicsData?.topics?.length,
              })
            } else {
              console.log('[stream/route] storyTopicsData ist nicht vorhanden:', {
                hasStoryTopicsData: false,
                storyTopicsDataValue: cachedQuery.storyTopicsData,
              })
            }
            console.log('[stream/route] Sende complete-Step:', {
              type: completeStep.type,
              hasStoryTopicsData: !!completeStep.storyTopicsData,
              answerLength: completeStep.answer?.length,
            })
            send(completeStep)
            
            // Speichere Cache-Check-Logs in der gecachten Query (für Debug-Zwecke)
            if (cachedQuery.queryId) {
              await updateQueryLogPartial(cachedQuery.queryId, {
                status: 'ok',
                processingLogs: [...(cachedQuery.processingLogs || []), ...cacheSteps],
              })
            }
            
            controller.close()
            isStreamActive = false
            return
          } else {
            // Cache-Check durchgeführt, aber kein Cache gefunden
            send({
              type: 'cache_check_complete',
              found: false,
              cacheHash: cacheHashForLog,
              documentCount,
            })
          }
        } catch (error) {
          // Bei Fehler im Cache-Check: Weiter mit normaler Verarbeitung
          console.error('[stream] Fehler beim Cache-Check:', error)
          send({
            type: 'cache_check_complete',
            found: false,
          })
        }
        
        // Wenn Cache gefunden wurde, wurde bereits return aufgerufen
        // An dieser Stelle wird nur fortgesetzt, wenn kein Cache gefunden wurde

        // Schritt 2: Filter aufbauen (für Retriever-Entscheidung benötigt)
        // WICHTIG: Filter wurden bereits oben für Cache-Check aufgebaut, verwende diese
        // (built wurde bereits im try-Block erstellt, falls Cache-Check durchgeführt wurde)
        
        // Wenn Cache-Check bereits durchgeführt wurde, wurden Filter bereits aufgebaut
        // Ansonsten baue Filter jetzt auf
        let built: { normalized: Record<string, unknown>; mongo: Record<string, unknown> }
        let retrieverDecision: { mode: 'chunk' | 'chunkSummary' | 'summary'; reason: string }
        let effectiveRetriever: 'chunk' | 'summary'
        let internalRetriever: 'chunk' | 'chunkSummary' | 'summary'
        
        if (retrieverForCache !== undefined) {
          // Filter wurden bereits oben aufgebaut, verwende die bereits getroffene Entscheidung
          // (Diese Variablen wurden bereits im try-Block gesetzt)
          // Wir müssen sie hier neu setzen, da sie im try-Block lokal waren
          const tempRetrieverForFilters: 'chunk' | 'summary' | 'chunkSummary' = explicitRetrieverValue 
            ? explicitRetrieverValue 
            : (isTOCQuery ? 'summary' : 'chunk')
          built = buildFilters(parsedUrl, ctx.library, userEmail || '', libraryId, tempRetrieverForFilters)
          await applyDraftExclusionToChunkFilter(
            built.mongo as Record<string, unknown>,
            getCollectionNameForLibrary(ctx.library),
            libraryId,
            userEmail || null,
          )
          // Erzeugte Webseiten sind keine Quelle — fuer alle Fragenden (website-ausschluss.ts).
          await applyWebsiteExclusionToChunkFilter(built.mongo as Record<string, unknown>, getCollectionNameForLibrary(ctx.library), libraryId)
          retrieverDecision = await decideRetrieverMode({
            libraryId,
            userEmail: userEmail || '',
            filter: built.mongo,
            isTOCQuery,
            explicitRetriever: explicitRetrieverValue,
          })
          effectiveRetriever = retrieverDecision.mode === 'chunkSummary' 
            ? 'chunk' 
            : retrieverDecision.mode === 'summary'
            ? 'summary'
            : 'chunk'
          internalRetriever = retrieverDecision.mode
        } else {
          // Filter wurden noch nicht aufgebaut (Cache-Check wurde übersprungen)
          const tempRetrieverForFilters: 'chunk' | 'summary' | 'chunkSummary' = explicitRetrieverValue 
            ? explicitRetrieverValue 
            : (isTOCQuery ? 'summary' : 'chunk')
          built = buildFilters(parsedUrl, ctx.library, userEmail || '', libraryId, tempRetrieverForFilters)
          await applyDraftExclusionToChunkFilter(
            built.mongo as Record<string, unknown>,
            getCollectionNameForLibrary(ctx.library),
            libraryId,
            userEmail || null,
          )
          // Erzeugte Webseiten sind keine Quelle — fuer alle Fragenden (website-ausschluss.ts).
          await applyWebsiteExclusionToChunkFilter(built.mongo as Record<string, unknown>, getCollectionNameForLibrary(ctx.library), libraryId)
          retrieverDecision = await decideRetrieverMode({
            libraryId,
            userEmail: userEmail || '',
            filter: built.mongo,
            isTOCQuery,
            explicitRetriever: explicitRetrieverValue,
          })
          effectiveRetriever = retrieverDecision.mode === 'chunkSummary' 
            ? 'chunk' 
            : retrieverDecision.mode === 'summary'
            ? 'summary'
            : 'chunk'
          internalRetriever = retrieverDecision.mode
          retrieverForCache = explicitRetrieverValue || effectiveRetriever
        }

        send({
          type: 'retriever_selected',
          retriever: effectiveRetriever, // UI-kompatibel (chunkSummary → chunk)
          reason: retrieverDecision.reason,
        })

        const modeNow = internalRetriever === 'summary' ? 'summaries' as const : 'chunks' as const

        // Schritt 3: Query-Log starten
        // Prüfe, ob es eine TOC-Frage ist (bereits oben definiert)
        
        queryId = await startQueryLog({
          libraryId,
          chatId: activeChatId,
          userEmail: userEmail || undefined,
          sessionId: sessionId || undefined,
          question: message,
          mode: modeNow,
          queryType: isTOCQuery ? 'toc' : 'question', // Setze queryType basierend auf der Frage
          answerLength,
          retriever: internalRetriever, // Verwende internen Retriever (kann chunkSummary sein)
          targetLanguage: effectiveTargetLanguageForLog, // Verwende konvertierte Sprache (nicht 'global')
          character: effectiveChatConfig.character, // Array (kann leer sein)
          accessPerspective: effectiveChatConfig.accessPerspective, // Array (kann leer sein)
          socialContext: effectiveChatConfig.socialContext,
          genderInclusive: effectiveChatConfig.genderInclusive,
          facetsSelected: facetsSelectedForCache, // Verwende facetsSelectedForCache für Cache (behält shortTitle)
          filtersNormalized: { ...built.normalized },
          documentCount, // Übergebe bereits berechnete documentCount (verhindert fehlerhafte Neuberechnung)
          llmModel: llmModelForCache, // Cache-Kontext (Modell)
          antwortregeln: antwortregelnAufgeloest, facettenKontext, // Cache-Kontext (Regeln, m2)
          regelsatz, // Name des Regelsatzes der Website-Sektion (nur Anzeige; der Text steckt im Hash)
        })
        
        // Speichere Cache-Check-Step auch im retrieval Array (auch wenn kein Cache gefunden wurde)
        if (cacheHashForLog !== undefined && documentCount !== undefined) {
          const cacheCheckStep = {
            indexName: '',
            namespace: '',
            stage: 'cache_check' as const,
            level: 'question' as const,
            cacheHash: cacheHashForLog,
            documentCount,
            cacheFound: false,
            startedAt: new Date(),
            endedAt: new Date(),
            timingMs: 0,
          }
          await appendRetrievalStep(queryId, cacheCheckStep)
        }

        // Schritt 5: Retriever ausführen (mit Status-Updates)
        send({ type: 'retrieval_start', retriever: effectiveRetriever })
        
        // LLM-Modell muss explizit gesetzt sein (deterministisch, kein Fallback)
        if (!llmModelParam) {
          throw new Error('llmModel Parameter ist erforderlich')
        }
        if (!llmTemperatureParam) {
          throw new Error('llmTemperature Parameter ist erforderlich')
        }
        const model = llmModelParam
        const temperature = Number(llmTemperatureParam)
        if (isNaN(temperature)) {
          throw new Error('llmTemperature muss eine gültige Zahl sein')
        }
        send({ type: 'llm_start', model, ...(modellWahl?.ersetztFuer ? { ersetztFuer: modellWahl.ersetztFuer } : {}) })

        // Normalisiere chatConfig für Orchestrator (character und accessPerspective müssen Arrays sein)
        const normalizedChatConfig = {
          ...effectiveChatConfig,
          character: normalizeCharacterToArray(effectiveChatConfig.character),
          accessPerspective: normalizeAccessPerspectiveToArray(effectiveChatConfig.accessPerspective),
        }

        // uiLocale wurde bereits oben definiert, verwende es hier
        const laufQueryId = queryId
        const laufMit = (llmModel: string) => runChatOrchestrated({
          retriever: internalRetriever, // Verwende internen Retriever (kann chunkSummary sein)
          libraryId,
          userEmail: userEmail,
          context: {},
          question: message,
          llmModel, // LLM-Modell (muss gesetzt sein)
          temperature: temperature, // Temperature (muss gesetzt sein)
          answerLength,
          filters: built.mongo,
          queryId: laufQueryId,
          chatId: activeChatId,
          chatConfig: normalizedChatConfig,
          chatHistory: chatHistory,
          facetsSelected: facetsSelected,
          facetDefs: facetDefs,
          isTOCQuery: isTOCQuery,
          apiKey: libraryApiKey,
          uiLocale: uiLocale, // UI-Locale für 'global' targetLanguage
          onProcessingStep: (step) => {
            // Prüfe, ob der Stream noch aktiv ist
            if (!isStreamActive) {
              return
            }
            
            // Alle Processing-Steps werden gesammelt und direkt gesendet
            collectedSteps.push(step)
            send(step)
          },
        })
        let lauf: Awaited<ReturnType<typeof laufMit>>
        try {
          lauf = await laufMit(model)
        } catch (fehler) {
          // Ausweich-Modell: nur wenn das Modell nachweislich ausgefallen ist (Probe scheitert,
          // Gegenprobe der Vorgabe klappt). Es wird abgeschaltet, die Frage laeuft mit der Vorgabe neu.
          const ersatz = await ersatzNachAusfall(model, fehler)
          if (!ersatz) throw fehler
          send({ type: 'llm_start', model: ersatz, ersetztFuer: model })
          lauf = await laufMit(ersatz)
          // Der Eintrag traegt den Cache-Schluessel des ausgefallenen Modells, die Antwort stammt
          // vom Ersatz (steht in `prompt.model`): aus der Treffer-Suche nehmen (chat-contracts §5).
          await updateQueryLogPartial(laufQueryId, { cacheInvalidatedAt: new Date() })
        }
        const { answer, references, suggestedQuestions, storyTopicsData, shortTitle } = lauf

        // D6: Kurztitel des Sprachmodells als Sitzungstitel (nur wenn diese Frage die Sitzung benannt hat)
        if (activeChatId && sitzungstitelAusDieserFrage && shortTitle) {
          await updateChatTitle(activeChatId, shortTitle)
        }

        // Schritt 10: Complete
        const completeStep: ChatProcessingStep = {
          type: 'complete',
          answer,
          references,
          suggestedQuestions,
          queryId,
          ...(activeChatId ? { chatId: activeChatId } : {}),
          ...(storyTopicsData && { storyTopicsData }),
          ...(shortTitle ? { shortTitle } : {}),
        }
        
        // Füge complete-Step zu den gesammelten Steps hinzu
        const allSteps = [...collectedSteps, completeStep]
        
        // Speichere Processing-Logs in der Datenbank
        await updateQueryLogPartial(queryId, {
          processingLogs: allSteps,
        })
        
        send(completeStep)

        // Prüfe, ob der Stream noch aktiv ist, bevor geschlossen wird
        // (kann bereits geschlossen sein, wenn der Client die Verbindung abgebrochen hat)
        if (isStreamActive) {
          try {
        controller.close()
          } catch (error) {
            // Ignoriere Fehler beim Schließen (Controller könnte bereits geschlossen sein)
            console.error('[api/chat/stream] Fehler beim Schließen des Controllers:', error)
          }
          isStreamActive = false
        }
      } catch (error) {
        console.error('[api/chat/stream] Error:', error)
        // D10d: Kennung fuer den Klartext der Oberflaeche; die technische Meldung bleibt als Detail.
        const dienstWeg = error instanceof Error && error.name === 'SecretaryServiceError' && error.message.includes('nicht erreichbar')
        const errorStep: ChatProcessingStep = {
          type: 'error',
          error: error instanceof Error ? error.message : String(error),
          ...(dienstWeg ? { code: 'dienst_nicht_erreichbar' as const } : {}),
        }
        
        // Query-Log finalisieren: bisher wurden nur processingLogs geschrieben — ohne status/error
        // blieb der Eintrag dauerhaft "pending" (z. B. bei SchemaValidationError nach dem LLM).
        try {
          if (queryId !== undefined) {
            const allSteps = [...collectedSteps, errorStep]
            const errorMessage =
              error instanceof Error ? error.message.slice(0, 4000) : String(error).slice(0, 4000)
            const errorRecord: NonNullable<QueryLog['error']> = {
              message: errorMessage,
              stage:
                error instanceof LlmProviderError && error.code
                  ? String(error.code)
                  : 'stream',
            }
            await updateQueryLogPartial(queryId, {
              status: 'error',
              error: errorRecord,
              processingLogs: allSteps,
            })
          }
        } catch (persistErr) {
          console.error('[api/chat/stream] Query-Log Fehler-Persistierung fehlgeschlagen:', persistErr)
        }
        
        // Prüfe, ob der Stream noch aktiv ist, bevor der Error-Step gesendet wird
        if (isStreamActive) {
          try {
        send(errorStep)
            try {
        controller.close()
            } catch (closeError) {
              // Ignoriere Fehler beim Schließen (Controller könnte bereits geschlossen sein)
              console.error('[api/chat/stream] Fehler beim Schließen des Controllers im catch-Block:', closeError)
            }
            isStreamActive = false
          } catch {
            // Ignoriere Fehler beim Senden des Error-Steps (z.B. wenn Controller bereits geschlossen)
            isStreamActive = false
          }
        }
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  })
}

