import type { SocialContext, TargetLanguage, AnswerLength, Retriever, Character, AccessPerspective } from '@/lib/chat/constants'
import type { StoryTopicsData } from '@/types/story-topics'
import type { DocReference, QuerySource } from '@ks/contracts'

export interface QueryRetrievalResultItem {
  id: string;
  type: 'chapter' | 'summary' | 'chunk';
  score?: number;
  distance?: number;
  metadata?: Record<string, unknown>;
  snippet?: string;
}

export interface QueryRetrievalStep {
  indexName: string;
  namespace?: string;
  stage: 'embed' | 'list' | 'query' | 'fetchNeighbors' | 'rerank' | 'aggregate' | 'llm' | 'cache_check';
  level: 'question' | 'chapter' | 'summary' | 'chunk' | 'chunkSummary' | 'answer';
  topKRequested?: number;
  topKReturned?: number;
  // Erweiterte Observability
  candidatesCount?: number; // Anzahl gefilterter Kandidaten (z. B. Docs)
  usedInPrompt?: number;    // Anzahl tatsächlich in Prompt eingeflossener Elemente (z. B. Docs)
  decision?: 'chapters' | 'summary' | 'teaser';
  filtersEffective?: {
    normalized?: Record<string, unknown>;
    mongo?: Record<string, unknown>;
  };
  queryVectorInfo?: { source: 'question' | 'rerank' | 'hybrid'; note?: string };
  results?: QueryRetrievalResultItem[];
  timingMs?: number;
  startedAt?: Date; // Startzeitpunkt des Schritts (für Trace/Gantt)
  endedAt?: Date;   // Endzeitpunkt des Schritts (für Trace/Gantt)
  // Cache-Informationen (für Debug-Zwecke)
  cacheHash?: string; // SHA-256 Hash der Cache-Parameter
  documentCount?: number; // Anzahl Dokumente zum Zeitpunkt des Cache-Checks
  cacheFound?: boolean; // Ob Cache gefunden wurde
  cachedQueryId?: string; // ID der gecachten Query (wenn gefunden)
}

export interface QueryPromptInfo {
  provider: 'openai' | 'anthropic' | 'azureOpenAI' | 'secretary' | 'other';
  model: string;
  temperature?: number;
  prompt: string; // secrets vorher entfernen/maskieren
  /**
   * Zahl der Nachrichten des Gespraechsverlaufs im Prompt (02.12.2026). `0` belegt: kein Verlauf einer
   * Sitzung im Text — nur dann zeigt die Prompt-Einsicht ihn auch bei einem Cache-Treffer einer anderen
   * Sitzung (`prompt-einsicht.ts`). Aeltere Logs tragen das Feld nicht.
   */
  verlaufNachrichten?: number;
}

export interface QueryTokenUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  /** Kosten laut Secretary; `null` = Aufruf ohne Preis (nie 0), fehlt = Secretary meldet (noch) keine Kosten. */
  cost?: number | null;
  costCurrency?: string;
}

export interface QuestionAnalysisInfo {
  recommendation: 'chunk' | 'summary' | 'unclear';
  confidence: 'high' | 'medium' | 'low';
  reasoning: string;
}

/**
 * Cache-Parameter, die für die Hash-Berechnung verwendet werden
 * 
 * Diese Parameter werden zusammengefasst gespeichert, um sie einfach für Debugging kopieren zu können.
 */
export interface CacheParams {
  libraryId: string;
  question: string;
  queryType?: 'toc' | 'question';
  answerLength?: AnswerLength; // Antwortlänge-Parameter (Teil des Cache-Hashes)
  targetLanguage?: TargetLanguage;
  character?: Character[];
  accessPerspective?: AccessPerspective[];
  socialContext?: SocialContext;
  genderInclusive?: boolean;
  retriever?: Retriever;
  facetsSelected?: Record<string, unknown>;
  documentCount?: number; // Anzahl Dokumente zum Zeitpunkt der Query
  llmModel?: string; // LLM-Modell-ID für Cache-Key
  antwortregeln?: string; // Aufgelöste Antwortregeln der Library (m2) — Teil des Cache-Hashes
  /** Name des benannten Regelsatzes (`?rules=<name>` einer Website-Sektion, 09.11.2026); fehlt = `antwortregeln`. Nur Anzeige — der Text ist über `antwortregeln` im Hash. */
  regelsatz?: string;
  facettenKontext?: string; // Labels und Wörterbuch der Facetten (m3) — Teil des Cache-Hashes
}

export interface QueryLog {
  queryId: string;
  /** Chat-ID, zu der diese Query gehört; die Themenuebersicht (`toc`) hat keine (D8). */
  chatId?: string;
  /** Name des benannten Regelsatzes (`?rules=<name>` einer Website-Sektion, 09.11.2026); fehlt = `antwortregeln`. Nur Anzeige — der Text ist Teil des Cache-Hashes. */
  regelsatz?: string;
  libraryId: string;
  /** E-Mail-Adresse des Benutzers (für authentifizierte Nutzer) */
  userEmail?: string;
  /** Session-ID für anonyme Nutzer (wenn kein userEmail vorhanden) */
  sessionId?: string;
  question: string;
  mode: 'concise' | 'verbose' | 'summaries' | 'chunks';
  /** Typ der Query: 'toc' für Inhaltsverzeichnis, 'question' für normale Fragen */
  queryType?: 'toc' | 'question';
  answerLength?: AnswerLength; // Antwortlänge-Parameter
  retriever?: Retriever; // Retriever-Methode
  /** Zielsprache für die Antwort */
  targetLanguage?: TargetLanguage;
  /** Charakter/Perspektive für die Antwort (Array, kann leer sein) */
  character?: Character[];
  /** Zugangsperspektive für die Antwort (Array, kann leer sein) */
  accessPerspective?: AccessPerspective[];
  /** Sozialer Kontext/Sprachebene */
  socialContext?: SocialContext;
  /** Gendergerechte Formulierung aktivieren/deaktivieren */
  genderInclusive?: boolean;
  facetsSelected?: Record<string, unknown>;
  filtersNormalized?: Record<string, unknown>;
  filtersMongo?: Record<string, unknown>;
  retrieval?: QueryRetrievalStep[];
  prompt?: QueryPromptInfo;
  answer?: string;
  // Referenzen und Treffer teilen ihre Form seit der Welle
  // „Galerie-Chat-Mittelschicht" mit der Galerie (@ks/contracts) — vorher
  // stand sie hier und in chat-response.ts je einmal ausgeschrieben.
  references?: DocReference[]; // Referenzen für die Antwort
  suggestedQuestions?: string[]; // Vorgeschlagene Folgefragen
  /**
   * Kurztitel der Frage vom Sprachmodell (D5, zwei bis vier Worte in der
   * Antwortsprache). Darstellung fuer die Story-Chronik — NICHT Teil von
   * `cacheHash`/`cacheParams`; alte Eintraege ohne Feld bekommen in der
   * Chronik den heuristischen Kurztitel.
   */
  shortTitle?: string;
  sources?: QuerySource[]; // zur schnellen Sicht
  timing?: { retrievalMs?: number; llmMs?: number; totalMs?: number };
  tokenUsage?: QueryTokenUsage;
  questionAnalysis?: QuestionAnalysisInfo; // Analyse-Ergebnis für Retriever-Auswahl
  /** Strukturierte Themenübersicht für TOC-Queries */
  storyTopicsData?: StoryTopicsData;
  /** User-freundliche Processing-Logs (nicht zu verwechseln mit internen Debug-Logs) */
  processingLogs?: import('./chat-processing').ChatProcessingStep[];
  /**
   * Deterministische Nachprüfung (m4): Verteilung der Facettenwerte der
   * zitierten Dokumente und Verstöße gegen Verbotslisten. Nur gesetzt, wenn
   * es einen Befund gab; der Antworttext wird nie umgeschrieben.
   */
  nachpruefung?: import('./nachpruefung').NachpruefungErgebnis;
  /** SHA-256 Hash der Cache-relevanten Parameter für schnelle Cache-Lookups */
  cacheHash?: string;
  /** Cache-Parameter zusammengefasst (für einfaches Debugging - einfach kopieren und posten) */
  cacheParams?: CacheParams;
  /**
   * Verwerfen statt löschen (Verwaltungssicht „Fragen & Antworten"):
   * Ist das Datum gesetzt, gilt der Eintrag NICHT mehr als Cache-Treffer
   * (`findQueryByQuestionAndContext`). Chronik, Sitzungen und populäre
   * Fragen lesen den Eintrag weiter — Besucher verlieren nichts.
   */
  cacheInvalidatedAt?: Date;
  createdAt: Date;
  status: 'pending' | 'ok' | 'error';
  error?: { message: string; stage?: string };
}




