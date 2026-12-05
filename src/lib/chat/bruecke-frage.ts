/**
 * @fileoverview EINE Frage an den Story-Modus stellen, ohne Browser (Welle F, `frage_stellen`).
 *
 * @description
 * Derselbe Weg wie die Stream-Route: Filter, Retriever-Entscheidung,
 * Antwortregeln, Nachpruefung, Query-Log. Mit `ohneCache: false` wird vorher
 * der Antwort-Cache befragt (derselbe Hash wie im UI); ein Treffer wird als
 * solcher benannt. `baseline` misst den Stand ohne Woerterbuch und Regeln.
 * Keine Zusammenfassung des Orchestrators — Antwort, Belege und
 * Nachpruefung kommen roh zurueck, damit der Agent sie pruefen kann.
 *
 * @module chat
 */

import { buildFilters } from '@/lib/chat/common/filters'
import { applyWebsiteExclusionToChunkFilter } from '@/lib/chat/website-ausschluss'
import { getCollectionNameForLibrary } from '@/lib/repositories/vector-repo'
import { decideRetrieverMode } from '@/lib/chat/common/retriever-decider'
import { runChatOrchestrated } from '@/lib/chat/orchestrator'
import { dokumenteNummerieren } from '@/lib/chat/common/zitatmarken'
import {
  ANSWER_LENGTH_DEFAULT,
  normalizeAccessPerspectiveToArray,
  normalizeCharacterToArray,
  type AccessPerspective,
  type AnswerLength,
  type Character,
  type SocialContext,
  type TargetLanguage,
} from '@/lib/chat/constants'
import { startQueryLog } from '@/lib/logging/query-logger'
import { findQueryByQuestionAndContext } from '@/lib/db/queries-repo'
import type { NachpruefungErgebnis } from '@/types/nachpruefung'
import { baueFrageKontext } from './golden-set/kontext'
import type { ModellHerkunft } from './golden-set/frage-modell'
import type { RetrieverWahl } from './golden-set/lauf'

/**
 * Perspektive wie die Stream-Route sie aus der Adresse liest (Handover W6):
 * Was fehlt, kommt aus der Library-Konfiguration — dieselbe Regel wie in der
 * Route ohne Parameter. Der Story-Modus schickt die Werte der Besucherin
 * (Perspektiven-Seite); wer dessen Cache treffen will, gibt sie hier mit.
 */
export interface FragePerspektive {
  targetLanguage?: TargetLanguage
  character?: Character[]
  accessPerspective?: AccessPerspective[]
  socialContext?: SocialContext
  genderInclusive?: boolean
  answerLength?: AnswerLength
}

export interface FrageAntwort {
  queryId: string
  cacheTreffer: boolean
  antwort: string
  retriever: string
  model: string
  /** `library` = chat.models.chat der Library; `standard` = Standard-Modell der App, weil die Library keines nennt. */
  modellHerkunft: ModellHerkunft
  baseline: boolean
  /** Name des gewaehlten Regelsatzes; fehlt = `antwortregeln` der Library. */
  regelsatz?: string
  /** Wirksame Perspektive (Teil des Cache-Schluessels). */
  perspektive: Required<FragePerspektive>
  /** Zahl der Dokumente im Prompt; `null` bei einem Cache-Treffer (dann wurde nichts gesucht). */
  anzahlDokumente: number | null
  /** Nummerierte Dokumente wie in den Belegen des UI; leer mit `ohneDokumente` und bei einem Cache-Treffer. */
  dokumente: Array<{ nummer: number; fileId: string; name: string | null; facetten: Record<string, unknown> }>
  /** Nummern der Dokumente, die die Antwort zitiert. */
  zitiert: number[]
  nachpruefung: NachpruefungErgebnis | null
  timing: { retrievalMs: number; llmMs: number } | null
}

export async function beantworteFrage(args: {
  libraryId: string
  userEmail: string
  frage: string
  ohneCache: boolean
  baseline: boolean
  retriever: RetrieverWahl
  temperature: number
  perspektive?: FragePerspektive
  /** Benannter Regelsatz der Library statt `antwortregeln` — der Weg der Website-Reiter (`?rules=<name>`). */
  regelsatz?: string
  /** Die Dokumentliste weglassen (sie ist gross); `anzahlDokumente` bleibt. */
  ohneDokumente?: boolean
}): Promise<FrageAntwort> {
  const { libraryId, userEmail } = args
  const frage = args.frage.trim()
  if (!frage) throw new Error('frage ist leer')
  const regelsatz = args.regelsatz?.trim() || undefined
  const kontext = await baueFrageKontext({ libraryId, userEmail, baseline: args.baseline, regelsatz })
  const { ctx, facetDefsFuerModell, antwortregeln, facettenKontext, apiKey, model, modellHerkunft } = kontext
  const wunsch = args.perspektive ?? {}
  const targetLanguage = wunsch.targetLanguage ?? kontext.chatConfig.targetLanguage
  if (targetLanguage === 'global') {
    throw new Error('Library-Sprache ist "global" (folgt der Oberflaeche der Besucherin) — targetLanguage ausdruecklich angeben, z. B. "de"')
  }
  const perspektive: Required<FragePerspektive> = {
    targetLanguage,
    character: wunsch.character ?? normalizeCharacterToArray(kontext.chatConfig.character),
    accessPerspective: wunsch.accessPerspective ?? normalizeAccessPerspectiveToArray(kontext.chatConfig.accessPerspective),
    socialContext: wunsch.socialContext ?? kontext.chatConfig.socialContext,
    genderInclusive: wunsch.genderInclusive ?? kontext.chatConfig.genderInclusive ?? false,
    answerLength: wunsch.answerLength ?? ANSWER_LENGTH_DEFAULT,
  }
  const chatConfig = { ...kontext.chatConfig, ...perspektive }
  // Cache-Kontext und Query-Log tragen DIESELBEN Werte — vorher schrieb der Log
  // keine Perspektive, die Suche fragte mit ihr, und kein Aufruf traf je (T6).
  const cacheKontext = {
    answerLength: perspektive.answerLength, targetLanguage: perspektive.targetLanguage, character: perspektive.character,
    accessPerspective: perspektive.accessPerspective, socialContext: perspektive.socialContext, genderInclusive: perspektive.genderInclusive,
  }
  const explicit = args.retriever === 'auto' ? null : args.retriever
  const built = buildFilters(new URL('http://bruecke.local/'), ctx.library, userEmail, libraryId, explicit ?? 'chunk')
  // Erzeugte Webseiten sind keine Quelle (website-ausschluss.ts).
  await applyWebsiteExclusionToChunkFilter(built.mongo as Record<string, unknown>, getCollectionNameForLibrary(ctx.library), libraryId)
  const entscheidung = await decideRetrieverMode({ libraryId, userEmail, filter: built.mongo, isTOCQuery: false, explicitRetriever: explicit })
  const retriever = entscheidung.mode

  if (!args.ohneCache) {
    // Cache-Hash wie im UI: Retriever auf chunk|summary normalisiert, Regeln und Facetten-Kontext im Hash.
    const treffer = await findQueryByQuestionAndContext({
      libraryId, userEmail, question: frage, queryType: 'question', ...cacheKontext,
      retriever: retriever === 'chunkSummary' ? 'chunk' : retriever, llmModel: model, antwortregeln, facettenKontext,
    })
    if (treffer?.answer?.trim()) {
      return {
        queryId: treffer.queryId, cacheTreffer: true, antwort: treffer.answer, retriever: treffer.retriever ?? retriever, model, modellHerkunft, baseline: args.baseline, ...(regelsatz ? { regelsatz } : {}), perspektive,
        anzahlDokumente: null, dokumente: [], zitiert: (treffer.references ?? []).map((r) => r.number), nachpruefung: treffer.nachpruefung ?? null, timing: null,
      }
    }
  }

  const queryId = await startQueryLog({
    libraryId, userEmail, question: frage, mode: retriever === 'summary' ? 'summaries' : 'chunks',
    queryType: 'question', ...cacheKontext, retriever, llmModel: model, antwortregeln, facettenKontext,
    // Name des Regelsatzes wie bei der Website: nur Anzeige, der Text steckt im Cache-Hash.
    ...(regelsatz ? { regelsatz } : {}),
    filtersNormalized: { ...built.normalized, bruecke: { werkzeug: 'frage_stellen', baseline: args.baseline } },
  })
  const output = await runChatOrchestrated({
    retriever, libraryId, userEmail, question: frage, answerLength: perspektive.answerLength, filters: built.mongo,
    queryId, context: {}, chatConfig, facetDefs: facetDefsFuerModell, apiKey, llmModel: model, temperature: args.temperature,
  })
  const gruppen = dokumenteNummerieren(output.sources)
  return {
    queryId, cacheTreffer: false, antwort: output.answer, retriever, model, modellHerkunft, baseline: args.baseline, ...(regelsatz ? { regelsatz } : {}), perspektive,
    anzahlDokumente: gruppen.length,
    dokumente: args.ohneDokumente ? [] : gruppen.map((g) => ({
      nummer: g.nummer, fileId: g.fileId, name: g.fileName ?? null,
      facetten: Object.fromEntries(kontext.facetDefs.map((d) => [d.metaKey, g.sources[0]?.metadata?.[d.metaKey] ?? null]).filter(([, v]) => v !== null)),
    })),
    zitiert: output.references.map((r) => r.number),
    nachpruefung: output.nachpruefung ?? null,
    timing: { retrievalMs: output.retrievalMs, llmMs: output.llmMs },
  }
}
