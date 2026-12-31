/**
 * @fileoverview Chat Configuration - Configuration Normalization and Validation
 * 
 * @description
 * Provides Zod schemas and normalization functions for chat configuration.
 * Validates and normalizes library chat configuration with defaults. Handles
 * vector index name derivation and configuration merging.
 * 
 * @module chat
 * 
 * @exports
 * - chatConfigSchema: Zod schema for chat configuration
 * - NormalizedChatConfig: Normalized chat configuration type
 * - normalizeChatConfig: Function to normalize chat configuration
 * 
 * @usedIn
 * - src/lib/chat/loader.ts: Loader uses config normalization
 * - src/lib/chat/orchestrator.ts: Orchestrator uses normalized config
 * - src/app/api/chat: API routes use config validation
 * 
 * @dependencies
 * - zod: Schema validation library
 * - @/types/library: LibraryChatConfig type
 * - @/lib/chat/constants: Chat constants for defaults
 */

import * as z from 'zod'
import { LibraryChatConfig } from '@/types/library'
import { BASE_FACET_DEFS } from '@/lib/detail-view-types/base-fields'
import { facetPflegeSchema, pruefePflege } from '@/lib/chat/facet-pflege'
import { detailViewTypeSchema } from '@/lib/detail-view-types/registry'
import { facetWerteSchema, pruefeWerteZuTyp } from './facet-werte'
import { localizedSchema } from './localized-schema'
import { LOCALIZED_FIELDS } from '@ks/contracts'
import { pruefeAntwortregelnZuFacetten } from './antwortregeln'
import {
  TARGET_LANGUAGE_ZOD_ENUM,
  TARGET_LANGUAGE_DEFAULT,
  CHARACTER_ARRAY_ZOD_SCHEMA,
  CHARACTER_DEFAULT,
  ACCESS_PERSPECTIVE_ARRAY_ZOD_SCHEMA,
  ACCESS_PERSPECTIVE_DEFAULT,
  SOCIAL_CONTEXT_ZOD_ENUM,
  SOCIAL_CONTEXT_DEFAULT,
  GENDER_INCLUSIVE_DEFAULT,
  normalizeCharacterToArray,
  normalizeAccessPerspectiveToArray,
} from './constants'

/** Eine Default-Facetten-Definition (Basis-Facetten tragen `mandatory: true`). */
export interface DefaultFacet {
  metaKey: string
  label: string
  type: 'string' | 'number' | 'boolean' | 'string[]' | 'date' | 'integer-range'
  multi: boolean
  visible: boolean
  /** Verbindliche Basis-Facette (nicht entfernbar). Siehe base-fields.ts. */
  mandatory?: boolean
}

/**
 * Zentrale Default-Facetten-Definition.
 * Wird verwendet für neue Libraries oder wenn keine Facetten konfiguriert sind.
 *
 * Reihenfolge: zuerst die verbindlichen Basis-Facetten (gemeinsamer Nenner jeder
 * Library, `mandatory: true`, siehe `BASE_FACET_DEFS`), danach ergaenzende Defaults.
 * `authors`/`source`/`tags` stammen aus den Basis-Facetten und werden hier nicht
 * dupliziert; `year` bleibt als abgeleitete (nicht verbindliche) Facette erhalten.
 */
export function getDefaultFacets(): DefaultFacet[] {
  const base: DefaultFacet[] = BASE_FACET_DEFS.map((d) => ({ ...d }))
  const additional: DefaultFacet[] = [
    { metaKey: 'year', label: 'Year', type: 'number', multi: true, visible: true },
    { metaKey: 'region', label: 'Region', type: 'string', multi: true, visible: true },
    { metaKey: 'docType', label: 'DocType', type: 'string', multi: true, visible: true },
    { metaKey: 'topics', label: 'Topics', type: 'string[]', multi: true, visible: false },
    { metaKey: 'language', label: 'Language', type: 'string', multi: true, visible: false },
    { metaKey: 'commercialStatus', label: 'Commercial', type: 'string', multi: true, visible: false },
  ]
  return [...base, ...additional]
}

/** `null` in gespeicherten Facetten-Feldern heißt „nicht gesetzt" (wie ein fehlender Schlüssel). */
function nullAlsUndefined(wert: unknown): unknown {
  return wert === null ? undefined : wert
}

/**
 * Zod-Schema für Chat-Konfiguration mit Defaults.
 * Achtung: Keine Secrets hier speichern.
 */
const chatConfigObjectSchema = z.object({
  placeholder: z.string().default('Schreibe deine Frage...'),
  maxChars: z.number().int().positive().max(4000).default(500),
  maxCharsWarningMessage: z.string().default('Deine Frage ist zu lang, bitte kürze sie.'),
  footerText: z.string().default(''),
  // ADR 0014: Fassungen von placeholder, maxCharsWarningMessage, footerText je Oberflächensprache
  localized: localizedSchema(LOCALIZED_FIELDS.chat),
  // Plan story-status-modalitaet (m2): Antwortregeln mit Platzhaltern auf gallery.facets.
  // Die Platzhalter-Prüfung hängt am Gesamtobjekt (superRefine unten).
  antwortregeln: z.string().optional(),
  // Benannte Regelsätze (Owner 09.11.2026): Name → Text; eine Website-Sektion
  // wählt per `rules=<name>`. Platzhalter-Prüfung je Eintrag im superRefine.
  // Eintrag: reiner Text oder { text, label?, description? } (01.12.2026) — mit `label`
  // steht der Regelsatz Besuchern als „Art der Antwort" zur Wahl. Ohne diese Form im
  // Schema verwirft Zod Bezeichnung und Erklärung beim Speichern still.
  antwortregelnVarianten: z.record(z.string(), z.union([
    z.string(),
    z.object({ text: z.string(), label: z.string().optional(), description: z.string().optional(), localized: localizedSchema(LOCALIZED_FIELDS.answerRuleSet) }),
  ])).optional(),
  companyLink: z.string().url().optional(),
  vectorStore: z.object({
    collectionName: z.string().min(1).optional(),
  }).default({}),
  // Embedding-Konfiguration (Modell und Dimension)
  embeddings: z.object({
    embeddingModel: z.string().default('voyage-3-large'),
    // Anbieter des Modells fuer den Kopf der Embedding-Dateien (ADR 0015, E19). Optional:
    // fehlt er, gilt die Tabelle bekannter Modelle (`library/embeddings/name.ts`); ohne dieses
    // Feld im Schema verwuerfe Zod den Wert beim Speichern still.
    embeddingProvider: z.string().min(1).optional(),
    chunkSize: z.number().int().positive().default(1000),
    chunkOverlap: z.number().int().nonnegative().default(200),
    dimensions: z.number().int().positive().default(2048), // Explizit speichern, nicht mehr automatisch ableiten
  }).default({
    embeddingModel: 'voyage-3-large',
    chunkSize: 1000,
    chunkOverlap: 200,
    dimensions: 2048,
  }),
  // Zielsprache für Chat-Antworten
  targetLanguage: TARGET_LANGUAGE_ZOD_ENUM.default(TARGET_LANGUAGE_DEFAULT),
  // Charakter/Profil für die Antwort-Perspektive (Array mit max. 3 Werten)
  // Unterstützt sowohl Single-Value (wird zu Array konvertiert) als auch Array
  character: CHARACTER_ARRAY_ZOD_SCHEMA.default(CHARACTER_DEFAULT),
  // Zugangsperspektive (Array mit max. 3 Werten)
  // Unterstützt sowohl Single-Value (wird zu Array konvertiert) als auch Array
  accessPerspective: ACCESS_PERSPECTIVE_ARRAY_ZOD_SCHEMA.default(ACCESS_PERSPECTIVE_DEFAULT),
  // Sozialer Kontext/Sprachebene
  socialContext: SOCIAL_CONTEXT_ZOD_ENUM.default(SOCIAL_CONTEXT_DEFAULT),
  // Gendergerechte Formulierung
  genderInclusive: z.boolean().default(GENDER_INCLUSIVE_DEFAULT),
  userPreferences: z.object({
    targetLanguage: TARGET_LANGUAGE_ZOD_ENUM.optional(),
    // userPreferences.character kann auch Single-Value oder Array sein
    character: CHARACTER_ARRAY_ZOD_SCHEMA.optional(),
    // userPreferences.accessPerspective kann auch Single-Value oder Array sein
    accessPerspective: ACCESS_PERSPECTIVE_ARRAY_ZOD_SCHEMA.optional(),
    socialContext: SOCIAL_CONTEXT_ZOD_ENUM.optional(),
    genderInclusive: z.boolean().optional(),
  }).optional(),
  // Feld für TOC-Queries: 'summary' (Standard) oder 'teaser' (kürzer, für Budget-Optimierung)
  // Wenn nicht gesetzt, wird automatisch das kürzere Feld gewählt (falls beide vorhanden)
  tocSummaryField: z.enum(['summary', 'teaser']).optional(),
  gallery: z.object({
    // Typ der Detailansicht ('book' für klassische Dokumente, 'session' für
    // Event-Sessions usw.). Die Werteliste kommt aus der zentralen Registry —
    // hier stand frueher eine eigene Kopie (Galerie-Audit, Befund 3c).
    detailViewType: detailViewTypeSchema.default('book'),
    // Galerie-Profil und Start (Plan galerie-buergeransicht, G3): ohne Feld
    // gilt experte bzw. alle; falsche Werte weist das Schema ab, nie still.
    standardProfil: z.enum(['gefuehrt', 'experte']).optional(),
    startAnsicht: z.enum(['fokus', 'alle']).optional(),
    // Fragefeld und Story-Knopf in der Detailansicht; ohne Feld sichtbar.
    showDetailQuestions: z.boolean().optional(),
    facets: z.array(z.object({
      metaKey: z.string().min(1), // Top‑Level Feld in docMetaJson (gleichzeitig Query-Param-Name)
      label: z.string().min(1).optional(),
      // ADR 0014: Fassungen der Bezeichnung je Oberflächensprache
      localized: localizedSchema(LOCALIZED_FIELDS.facet),
      type: z.enum(['string','number','boolean','string[]','date','integer-range']).default('string'),
      multi: z.boolean().default(true),
      visible: z.boolean().default(true),
      // Verbindliche Basis-Facette (nicht entfernbar); wird beim Parsen erzwungen.
      mandatory: z.boolean().optional(),
      buckets: z.array(z.object({ label: z.string(), min: z.number().int(), max: z.number().int() })).optional(),
      // Reihenfolge und Umfang der Filterwerte (Owner 10.11.2026, facet-sortierung.ts).
      // Standen bisher nur im Formular-Schema: Zod verwarf sie hier, die Galerie
      // sortierte jeden Filter aufsteigend nach Wert. `null` aus älteren
      // Ständen heißt „nicht gesetzt".
      sort: z.preprocess(nullAlsUndefined, z.enum(['alpha', 'count']).optional()),
      sortDirection: z.preprocess(nullAlsUndefined, z.enum(['asc', 'desc']).optional()),
      max: z.preprocess(nullAlsUndefined, z.number().int().positive().optional()),
      columns: z.preprocess(nullAlsUndefined, z.number().int().min(1).max(3).optional()),
      // Plan story-status-modalitaet (m1): Ingest-Kontext und Bedeutungs-Wörterbuch.
      // Zod strippt unbekannte Schlüssel — ohne Eintrag hier kämen die Felder nie
      // bei parseFacetDefs an.
      ingestKontext: z.boolean().optional(),
      werte: facetWerteSchema.optional(),
      // Feldpflege: wer den Zusatz hat, ändert dieses Feld über eine Auswahlliste (facet-pflege.ts).
      pflege: facetPflegeSchema.optional(),
    }).superRefine(pruefeWerteZuTyp).superRefine(pruefePflege)).default(getDefaultFacets())
  }).default({
    detailViewType: 'book',
    facets: getDefaultFacets()
  }),
})

/**
 * Chat-Konfiguration inkl. Querprüfung: Platzhalter in `antwortregeln` müssen
 * auf Facetten in `gallery.facets` zeigen (Legende nur mit Wörterbuch).
 */
export const chatConfigSchema = chatConfigObjectSchema.superRefine(pruefeAntwortregelnZuFacetten)

export type NormalizedChatConfig = z.infer<typeof chatConfigSchema>

/**
 * Gibt die Default-Embedding-Konfiguration zurück (aus zentralem Schema).
 * Diese Funktion sollte verwendet werden, um konsistente Defaults zu erhalten.
 */
export function getDefaultEmbeddings(): {
  embeddingModel: string
  chunkSize: number
  chunkOverlap: number
  dimensions: number
} {
  // Verwende das zentrale Schema, um Defaults zu extrahieren
  const defaultConfig = chatConfigSchema.parse({})
  return defaultConfig.embeddings
}

/**
 * Einbettungsmodell einer Library, wie der Ingest es nimmt (`getEmbeddingConfig`).
 * Welle H4b-4: Geraet und Web-Instanz vergleichen es, bevor Vektoren in den Index gehen.
 */
export function getEmbeddingModelForLibrary(chatConfig?: LibraryChatConfig): string {
  return chatConfig?.embeddings?.embeddingModel || getDefaultEmbeddings().embeddingModel
}

/**
 * Validiert und setzt Defaults für die Chat-Konfiguration.
 */
export function normalizeChatConfig(config: unknown): NormalizedChatConfig {
  // Tolerantes Normalisieren: Strings (JSON) akzeptieren
  let cfg: unknown = config
  if (typeof cfg === 'string') {
    try { cfg = JSON.parse(cfg) as unknown } catch { cfg = {} }
  }
  
  // Migration: gallery.facets als Array<string> → Array<{metaKey,...}>
  // Migration: embeddings-Dimension setzen wenn nicht vorhanden (basierend auf Model)
  if (cfg && typeof cfg === 'object') {
    const c = cfg as { 
      gallery?: { facets?: unknown }
      character?: unknown
      userPreferences?: { character?: unknown }
      vectorStore?: { indexOverride?: string; collectionName?: string }
      embeddings?: { embeddingModel?: string; dimensions?: number }
    }
    
    // Migration: Setze dimensions wenn nicht vorhanden (basierend auf Model)
    if (c.embeddings && !c.embeddings.dimensions) {
      const defaults = getDefaultEmbeddings()
      const model = c.embeddings.embeddingModel || defaults.embeddingModel
      if (model.includes('text-embedding-3-large')) {
        c.embeddings.dimensions = 3072
      } else {
        c.embeddings.dimensions = defaults.dimensions // Standard aus zentralem Schema
      }
    }
    
    // Gallery facets migration
    const raw = c?.gallery?.facets
    if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] !== 'object') {
      const mapped = (raw as unknown[]).map(v => {
        const k = typeof v === 'string' ? v : String(v)
        if (!k) return null
        return { metaKey: k, label: k, type: 'string', multi: true, visible: true }
      }).filter(Boolean) as Array<unknown>
      if (c.gallery) c.gallery.facets = mapped
    }
    
    // Character normalisieren: Single-Value zu Array konvertieren
    if (c.character !== undefined) {
      c.character = normalizeCharacterToArray(c.character)
    }
    
    // AccessPerspective normalisieren: Single-Value zu Array konvertieren
    if ((c as { accessPerspective?: unknown }).accessPerspective !== undefined) {
      (c as { accessPerspective: unknown }).accessPerspective = normalizeAccessPerspectiveToArray((c as { accessPerspective: unknown }).accessPerspective)
    }
    
    // userPreferences.character normalisieren
    if (c.userPreferences?.character !== undefined) {
      c.userPreferences.character = normalizeCharacterToArray(c.userPreferences.character)
    }
    
    // userPreferences.accessPerspective normalisieren
    if ((c.userPreferences as { accessPerspective?: unknown } | undefined)?.accessPerspective !== undefined) {
      (c.userPreferences as { accessPerspective: unknown }).accessPerspective = normalizeAccessPerspectiveToArray((c.userPreferences as { accessPerspective: unknown }).accessPerspective)
    }
  }
  
  return chatConfigSchema.parse(cfg ?? {})
}

/**
 * Erzeugt einen vektor-index-kompatiblen Namen aus einem beliebigen String.
 * Regeln: kleingeschrieben, nur [a-z0-9-], keine doppelten Bindestriche, max 45 Zeichen, darf nicht mit Ziffer beginnen.
 */
export function slugifyIndexName(input: string): string {
  const lower = input.toLowerCase()
  // Ersetze Nicht-Alphanumerisches durch '-'
  const replaced = lower.normalize('NFKD').replace(/[^a-z0-9]+/g, '-')
  // Entferne führende/trailing '-'
  let trimmed = replaced.replace(/^-+|-+$/g, '')
  // Kein doppeltes '-'
  trimmed = trimmed.replace(/-+/g, '-')
  // Darf nicht leer sein
  if (!trimmed) trimmed = 'library'
  // Darf nicht mit Ziffer beginnen
  if (/^[0-9]/.test(trimmed)) trimmed = `lib-${trimmed}`
  // Max-Länge beschränken (MongoDB Collection Name Limit ~45)
  if (trimmed.length > 45) trimmed = trimmed.slice(0, 45).replace(/-+$/g, '')
  return trimmed
}

/**
 * Ermittelt die Embedding-Dimension aus der Library Config.
 * WICHTIG: Dimension muss explizit in der Config gespeichert sein (wird nicht mehr automatisch abgeleitet).
 * 
 * @param chatConfig Optional: Library Chat Config
 * @returns Embedding-Dimension (Standard: 2048)
 */
export function getEmbeddingDimensionForModel(chatConfig?: LibraryChatConfig): number {
  const embeddingsConfig = chatConfig?.embeddings
  
  // Explizit gesetzte Dimension verwenden (muss immer vorhanden sein)
  if (embeddingsConfig?.dimensions && embeddingsConfig.dimensions > 0) {
    return embeddingsConfig.dimensions
  }
  
  // Fallback: 2048 (sollte nicht vorkommen, da dimensions immer gesetzt sein sollte)
  console.warn('[getEmbeddingDimensionForModel] Keine Dimension in Config gefunden, verwende Fallback 2048')
  return 2048
}



