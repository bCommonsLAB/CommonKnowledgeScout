"use client"

/**
 * useChatForm — zentraler Hook für ChatForm.
 *
 * Kapselt:
 * - Zod-Schema + Typen
 * - React-Hook-Form Initialisierung
 * - useEffect zum Befüllen der Form aus der aktiven Library
 * - Thumbnail-Statistiken (laden, reparieren, regenerieren, Varianten)
 * - onSubmit Handler
 *
 * Extrahiert aus chat-form.tsx im Zuge von Welle 3-IV-b (Modul-Split).
 */

import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import * as z from "zod"
import { useEffect, useState, useCallback, useMemo } from "react"
import { useActiveLibraryId, useLibraries, useSetLibraries } from '@ks/shell/react'
import type { ClientLibrary } from '@/types/library'
import { toast } from '@ks/ui'
import { buildVectorSearchIndexDefinitionForLibrary, getCollectionNameForLibrary } from '@/lib/chat/vector-search-index'
import { detailViewTypeSchema, isValidDetailViewType, type DetailViewType } from '@/lib/detail-view-types/registry'
import {
  TARGET_LANGUAGE_ZOD_ENUM,
  TARGET_LANGUAGE_DEFAULT,
  CHARACTER_ARRAY_ZOD_SCHEMA,
  CHARACTER_DEFAULT,
  SOCIAL_CONTEXT_ZOD_ENUM,
  SOCIAL_CONTEXT_DEFAULT,
  isValidSocialContext,
  isValidCharacterArray,
  isValidTargetLanguage,
  normalizeCharacterToArray,
  type Character,
} from '@/lib/chat/constants'
import { useTranslation } from '@ks/i18n/react'
import type { Library } from '@/types/library'
import { getDefaultFacets, getDefaultEmbeddings } from '@/lib/chat/config'
import { facetPflegeSchema, pruefePflege } from '@/lib/chat/facet-pflege'
import { facetWerteSchema, pruefeWerteZuTyp } from '@/lib/chat/facet-werte'
import { localizedSchema } from '@/lib/chat/localized-schema'
import { LOCALIZED_FIELDS } from '@ks/contracts'
import { pruefeAntwortregelnFormular, variantenAlsListe, variantenAlsRecord } from '@/lib/chat/antwortregeln-formular'
import type { AntwortregelnEintrag } from '@ks/contracts'
import { normalizeGalleryCardDensity } from '@ks/module-explorer/react'
import { standardProfilAus, startAnsichtAus } from '../galerie-profil-werte'

// Zod-Schema für Chat-Konfiguration
export const chatFormSchema = z.object({
  placeholder: z.string().optional(),
  maxChars: z.coerce.number().int().positive().max(4000).optional(),
  maxCharsWarningMessage: z.string().optional(),
  footerText: z.string().optional(),
  /** Antwortregeln der Library (Markdown mit {{facette:…}} / {{legende:…}}); Platzhalter-Prüfung im superRefine unten */
  antwortregeln: z.string().optional(),
  /** Benannte Regelsätze (Owner 09.11.2026) als Liste fürs Formular; gespeichert als Record name → text */
  antwortregelnVarianten: z.array(z.object({ name: z.string(), text: z.string(), label: z.string().optional(), description: z.string().optional(), localized: localizedSchema(LOCALIZED_FIELDS.answerRuleSet) })).optional(),
  companyLink: z.string().url().optional().or(z.literal("")).transform(v => v || undefined),
  embeddings: z.object({
    embeddingModel: z.string().optional(),
    chunkSize: z.coerce.number().int().positive().optional(),
    chunkOverlap: z.coerce.number().int().nonnegative().optional(),
    dimensions: z.coerce.number().int().positive().optional(),
  }).optional(),
  /** Standard-LLM-Modell für Chat-Antworten */
  chatLlmModel: z.string().optional(),
  targetLanguage: z.preprocess(
    (val) => {
      if (val === '' || val === undefined || val === null) return TARGET_LANGUAGE_DEFAULT
      return val
    },
    TARGET_LANGUAGE_ZOD_ENUM.default(TARGET_LANGUAGE_DEFAULT)
  ),
  character: z.preprocess(
    (val) => {
      if (val === '' || val === undefined || val === null) return CHARACTER_DEFAULT
      return normalizeCharacterToArray(val)
    },
    CHARACTER_ARRAY_ZOD_SCHEMA.default(CHARACTER_DEFAULT)
  ),
  socialContext: z.preprocess(
    (val) => {
      if (val === '' || val === undefined || val === null) return SOCIAL_CONTEXT_DEFAULT
      return val
    },
    SOCIAL_CONTEXT_ZOD_ENUM.default(SOCIAL_CONTEXT_DEFAULT)
  ),
  gallery: z.object({
    detailViewType: z.preprocess(
      (val) => {
        // Konvertiere leere Strings und undefined zu 'book'
        if (val === '' || val === undefined || val === null) return 'book';
        return val;
      },
      // Werteliste aus der zentralen Registry (Galerie-Audit, Befund 3c)
      detailViewTypeSchema.default('book')
    ),
    // Gruppierung: 'none' = keine, 'year' = nach Jahr, oder ein Facetten-Key
    groupByField: z.preprocess(
      (val) => {
        if (val === '' || val === undefined || val === null) return 'year';
        return val;
      },
      z.string().default('year')
    ),
    // Default-Sortierung: 'upsertedAt' = Standard (zuletzt aktualisiert),
    // sonst ein Facetten-Key (z.B. 'date') — sortiert auf docMetaJson.<feld>.
    defaultSortField: z.preprocess(
      (val) => {
        if (val === '' || val === undefined || val === null) return 'upsertedAt';
        return val;
      },
      z.string().default('upsertedAt')
    ),
    defaultSortDirection: z.preprocess(
      (val) => {
        if (val === '' || val === undefined || val === null) return 'desc';
        return val;
      },
      z.enum(['asc', 'desc']).default('desc')
    ),
    facets: z.array(z.object({
      metaKey: z.string().min(1),
      label: z.string().optional(),
      /** ADR 0014: Fassungen der Bezeichnung — ohne Eintrag verwarf das Speichern sie still */
      localized: localizedSchema(LOCALIZED_FIELDS.facet),
      type: z.enum(["string","number","boolean","string[]","date","integer-range"]).default("string"),
      multi: z.boolean().default(true),
      visible: z.boolean().default(true),
      /** Wenn true, als Spalte in der Galerie-Tabellenansicht anzeigen */
      showInTable: z.boolean().optional().default(false),
      sort: z.enum(['alpha','count']).optional(),
      /** Richtung zu `sort` (facet-sortierung.ts); ohne Angabe die gewohnte */
      sortDirection: z.enum(['asc','desc']).optional(),
      max: z.coerce.number().int().positive().optional(),
      columns: z.coerce.number().int().min(1).max(2).optional(),
      /** Facette geht als Klartext in Chunk-Vorspann und Dokument-Embedding (Ingest) */
      ingestKontext: z.boolean().optional(),
      /** Bedeutungs-Wörterbuch je Wert — Schema geteilt mit dem Server (facet-werte.ts) */
      werte: facetWerteSchema.optional(),
      /** Feldpflege über Auswahllisten — Schema geteilt mit dem Server (facet-pflege.ts) */
      pflege: facetPflegeSchema.optional(),
    }).superRefine(pruefeWerteZuTyp).superRefine(pruefePflege)).default(getDefaultFacets().slice(0, 6)),
    galleryCardDensity: z.preprocess(
      (val) => {
        if (val === '' || val === undefined || val === null) return 'comfortable'
        return val
      },
      z.enum(['compact', 'comfortable']).default('comfortable')
    ),
    // Anzeige: Generisches SDG-Profil (SDG-Rad) in der Detailansicht. Default false.
    showSdgProfile: z.boolean().optional().default(false),
    /** Fragefeld und Story-Knopf in der Detailansicht; Vorgabe sichtbar. */
    showDetailQuestions: z.boolean().default(true),
    /** Galerie-Profil beim Oeffnen (Plan galerie-buergeransicht, G3); experte = heutige Ansicht. */
    standardProfil: z.enum(['gefuehrt', 'experte']).default('experte'),
    /** Start ohne Adress-Parameter: fokus = Sterne-Rangliste, alle = ungefilterte Liste. */
    startAnsicht: z.enum(['fokus', 'alle']).default('alle'),
    /**
     * Generische Graph-Modus-Config (Zielbild §8). Komplexe Felder
     * (colorMap, edgeSources) werden in der Settings-UI nicht editiert, aber
     * über `form.reset`/`onSubmit` durchgereicht — damit beim Speichern keine
     * Werte verloren gehen (library-config-field.mdc, Schritt 4/5).
     */
    graph: z.object({
      enabled: z.boolean().default(false),
      defaultEdgeSource: z.enum(['relations', 'sharedMeta', 'similarity']).default('sharedMeta'),
      sizeField: z.string().optional(),
      opacityField: z.string().optional(),
      colorField: z.string().optional(),
      colorMap: z.record(z.string()).optional(),
      maxEdgesPerNode: z.coerce.number().int().positive().optional(),
      maxEdgesTotal: z.coerce.number().int().positive().optional(),
      minWeight: z.coerce.number().min(0).max(1).optional(),
      edgeSources: z.object({
        relations: z.object({
          enabled: z.boolean().optional(),
          relationType: z.string().optional(),
          relationPrompt: z.string().optional(),
        }).optional(),
        sharedMeta: z.object({
          enabled: z.boolean().optional(),
          fields: z.array(z.string()).optional(),
          mode: z.enum(['hub', 'projection']).optional(),
          minShared: z.coerce.number().int().positive().optional(),
        }).optional(),
        similarity: z.object({
          enabled: z.boolean().optional(),
          topK: z.coerce.number().int().positive().optional(),
        }).optional(),
      }).optional(),
    }).optional(),
  }).optional(),
  /** Azure Blob Ingestion: Binary Storage */
  ingestionStorageUseCustom: z.boolean().optional(),
  ingestionConnectionString: z.string().optional(),
  ingestionContainerName: z.string().optional(),
})
  // Platzhalter in antwortregeln müssen auf gallery.facets zeigen (Legende nur
  // mit Wörterbuch) — dieselbe Regel wie im Server-Schema (config.ts).
  .superRefine(pruefeAntwortregelnFormular)

export type ChatFormValues = z.infer<typeof chatFormSchema>

/** Thumbnail-Statistik */
export interface ThumbnailStats {
  total?: number
  withCoverImage?: number
  missingThumbnails?: number
  alreadyRepaired?: number
}

/** Varianten-Statistik */
export interface VariantStats {
  total?: number
  missingVariant?: number
  alreadyCorrect?: number
}

/** Rückgabe-Typ von useChatForm */
export interface UseChatFormResult {
  form: ReturnType<typeof useForm<ChatFormValues>>
  activeLibrary: ClientLibrary | undefined
  isLoading: boolean
  showIndexDialog: boolean
  setShowIndexDialog: (v: boolean) => void
  showSearchIndexDialog: boolean
  setShowSearchIndexDialog: (v: boolean) => void
  indexDefinition: string
  collectionName: string
  initialFacets: Array<{ metaKey: string; type?: string }>
  thumbnailStats: ThumbnailStats | null
  isRepairingThumbnails: boolean
  repairProgress: number
  repairTotal: number
  isRegeneratingThumbnails: boolean
  regenerateProgress: number
  regenerateTotal: number
  variantStats: VariantStats | null
  isRepairingVariants: boolean
  isLoadingStats: boolean
  statsError: string | null
  azureIngestionCustom: boolean
  azureContainerWatched: string
  defaultEmbeddings: ReturnType<typeof getDefaultEmbeddings>
  loadThumbnailStats: () => Promise<void>
  handleRepairThumbnails: () => Promise<void>
  handleRegenerateThumbnails: () => Promise<void>
  handleRepairVariants: () => Promise<void>
  onSubmit: (data: ChatFormValues) => Promise<void>
}

/**
 * Haupthook für das Chat-Einstellungsformular.
 * Kapselt den gesamten State und alle Handler-Funktionen.
 */
export function useChatForm(): UseChatFormResult {
  const { t } = useTranslation()
  const libraries = useLibraries()
  const setLibraries = useSetLibraries()
  const activeLibraryId = useActiveLibraryId()
  const [isLoading, setIsLoading] = useState(false)
  const [showIndexDialog, setShowIndexDialog] = useState(false)
  const [showSearchIndexDialog, setShowSearchIndexDialog] = useState(false)
  const [indexDefinition, setIndexDefinition] = useState<string>('')
  const [collectionName, setCollectionName] = useState<string>('')
  const [initialFacets, setInitialFacets] = useState<Array<{ metaKey: string; type?: string }>>([])

  // Thumbnail-Reparatur States
  const [thumbnailStats, setThumbnailStats] = useState<ThumbnailStats | null>(null)
  const [isRepairingThumbnails, setIsRepairingThumbnails] = useState(false)
  const [repairProgress, setRepairProgress] = useState(0)
  const [repairTotal, setRepairTotal] = useState(0)

  // Thumbnail-Regenerierung States
  const [isRegeneratingThumbnails, setIsRegeneratingThumbnails] = useState(false)
  const [regenerateProgress, setRegenerateProgress] = useState(0)
  const [regenerateTotal, setRegenerateTotal] = useState(0)

  // Variant-Reparatur States
  const [variantStats, setVariantStats] = useState<VariantStats | null>(null)
  const [isRepairingVariants, setIsRepairingVariants] = useState(false)

  // Statistiken
  const [isLoadingStats, setIsLoadingStats] = useState(false)
  const [statsError, setStatsError] = useState<string | null>(null)

  const activeLibrary = libraries.find(lib => lib.id === activeLibraryId)
  // Stabile Referenz fuer defaultEmbeddings: getDefaultEmbeddings() liefert
  // bei jedem Aufruf ein NEUES Objekt (chatConfigSchema.parse({})). Ohne
  // useMemo wuerde der Effekt unten bei jedem Render neu laufen und via
  // form.reset() eine Endlosschleife ausloesen ("Maximum update depth").
  const defaultEmbeddings = useMemo(() => getDefaultEmbeddings(), [])

  const form = useForm<ChatFormValues>({
    resolver: zodResolver(chatFormSchema),
    mode: 'onChange',
    defaultValues: {
      placeholder: t('settings.chatForm.placeholderDefault'),
      maxChars: 500,
      maxCharsWarningMessage: t('settings.chatForm.maxCharsWarningDefault'),
      footerText: "",
      companyLink: "",
      antwortregeln: "",
      antwortregelnVarianten: [],
      embeddings: defaultEmbeddings,
      targetLanguage: TARGET_LANGUAGE_DEFAULT,
      character: CHARACTER_DEFAULT,
      socialContext: SOCIAL_CONTEXT_DEFAULT,
      gallery: {
        detailViewType: 'book',
        groupByField: 'year',
        defaultSortField: 'upsertedAt',
        defaultSortDirection: 'desc',
        facets: getDefaultFacets().slice(0, 6),
        galleryCardDensity: 'comfortable',
        showSdgProfile: false,
        showDetailQuestions: true,
        standardProfil: 'experte',
        startAnsicht: 'alle',
        graph: { enabled: false, defaultEdgeSource: 'sharedMeta' },
      },
      ingestionStorageUseCustom: false,
      ingestionConnectionString: '',
      ingestionContainerName: '',
    },
  })

  const azureIngestionCustom = form.watch('ingestionStorageUseCustom') ?? false
  const azureContainerWatched = form.watch('ingestionContainerName') || ''

  // Form aus aktiver Library befüllen
  useEffect(() => {
    if (activeLibrary?.config?.chat) {
      const c = activeLibrary.config.chat as unknown as Record<string, unknown>

      const galleryConfig = c.gallery as {
        detailViewType?: unknown
        groupByField?: string
        defaultSortField?: string
        defaultSortDirection?: string
        facets?: unknown
        galleryCardDensity?: unknown
        showSdgProfile?: unknown
        showDetailQuestions?: unknown
        standardProfil?: unknown
        startAnsicht?: unknown
        graph?: import('@/types/library').GalleryGraphConfig
      } | undefined
      const detailViewType = galleryConfig?.detailViewType

      // Gueltigkeit gegen die zentrale Registry (Galerie-Audit, Befund 3c)
      let finalViewType: DetailViewType = 'book'
      if (isValidDetailViewType(detailViewType)) {
        finalViewType = detailViewType
      }

      let finalTargetLanguage: typeof TARGET_LANGUAGE_DEFAULT = TARGET_LANGUAGE_DEFAULT
      if (isValidTargetLanguage(c.targetLanguage)) {
        finalTargetLanguage = c.targetLanguage
      }

      let finalCharacter: Character[] = CHARACTER_DEFAULT
      if (isValidCharacterArray(c.character)) {
        finalCharacter = c.character
      } else {
        finalCharacter = normalizeCharacterToArray(c.character)
      }

      let finalSocialContext: typeof SOCIAL_CONTEXT_DEFAULT = SOCIAL_CONTEXT_DEFAULT
      if (isValidSocialContext(c.socialContext)) {
        finalSocialContext = c.socialContext
      }

      const rawFacets = galleryConfig?.facets
      const facetsArray = Array.isArray(rawFacets) ? rawFacets : getDefaultFacets().slice(0, 6)

      form.reset({
        placeholder: typeof c.placeholder === 'string' ? c.placeholder : t('settings.chatForm.placeholderDefault'),
        maxChars: typeof c.maxChars === 'number' ? c.maxChars : 500,
        maxCharsWarningMessage: typeof c.maxCharsWarningMessage === 'string' ? c.maxCharsWarningMessage : t('settings.chatForm.maxCharsWarningDefault'),
        footerText: typeof c.footerText === 'string' ? c.footerText : "",
        antwortregeln: typeof c.antwortregeln === 'string' ? c.antwortregeln : "",
        antwortregelnVarianten: variantenAlsListe(c.antwortregelnVarianten as Record<string, AntwortregelnEintrag> | undefined),
        companyLink: typeof c.companyLink === 'string' ? c.companyLink : "",
        embeddings: {
          embeddingModel: typeof (c.embeddings as { embeddingModel?: string })?.embeddingModel === 'string'
            ? (c.embeddings as { embeddingModel?: string })!.embeddingModel
            : defaultEmbeddings.embeddingModel,
          chunkSize: typeof (c.embeddings as { chunkSize?: number })?.chunkSize === 'number'
            ? (c.embeddings as { chunkSize?: number })!.chunkSize
            : defaultEmbeddings.chunkSize,
          chunkOverlap: typeof (c.embeddings as { chunkOverlap?: number })?.chunkOverlap === 'number'
            ? (c.embeddings as { chunkOverlap?: number })!.chunkOverlap
            : defaultEmbeddings.chunkOverlap,
          dimensions: typeof (c.embeddings as { dimensions?: number })?.dimensions === 'number'
            ? (c.embeddings as { dimensions?: number })!.dimensions
            : defaultEmbeddings.dimensions,
        },
        chatLlmModel: (activeLibrary.config?.chat as { models?: { chat?: string } })?.models?.chat || '',
        targetLanguage: finalTargetLanguage,
        character: finalCharacter,
        socialContext: finalSocialContext,
        gallery: {
          detailViewType: finalViewType,
          groupByField: typeof galleryConfig?.groupByField === 'string' ? galleryConfig.groupByField : 'year',
          defaultSortField: typeof galleryConfig?.defaultSortField === 'string' && galleryConfig.defaultSortField
            ? galleryConfig.defaultSortField
            : 'upsertedAt',
          defaultSortDirection: galleryConfig?.defaultSortDirection === 'asc' ? 'asc' : 'desc',
          facets: facetsArray,
          galleryCardDensity: normalizeGalleryCardDensity(galleryConfig?.galleryCardDensity),
          showSdgProfile: galleryConfig?.showSdgProfile === true,
          showDetailQuestions: galleryConfig?.showDetailQuestions !== false,
          standardProfil: standardProfilAus(galleryConfig?.standardProfil),
          startAnsicht: startAnsichtAus(galleryConfig?.startAnsicht),
          // Graph-Config vollständig durchreichen (inkl. colorMap/edgeSources),
          // damit beim Speichern keine Werte verloren gehen.
          graph: {
            enabled: galleryConfig?.graph?.enabled === true,
            defaultEdgeSource: galleryConfig?.graph?.defaultEdgeSource ?? 'sharedMeta',
            sizeField: galleryConfig?.graph?.sizeField,
            opacityField: galleryConfig?.graph?.opacityField,
            colorField: galleryConfig?.graph?.colorField,
            colorMap: galleryConfig?.graph?.colorMap,
            maxEdgesPerNode: galleryConfig?.graph?.maxEdgesPerNode,
            maxEdgesTotal: galleryConfig?.graph?.maxEdgesTotal,
            minWeight: galleryConfig?.graph?.minWeight,
            edgeSources: galleryConfig?.graph?.edgeSources,
          },
        },
        ingestionStorageUseCustom: typeof (activeLibrary.config?.ingestionStorage as { useCustomConfig?: boolean })?.useCustomConfig === 'boolean'
          ? (activeLibrary.config?.ingestionStorage as { useCustomConfig?: boolean })!.useCustomConfig
          : false,
        ingestionConnectionString: typeof (activeLibrary.config?.ingestionStorage as { connectionString?: string })?.connectionString === 'string'
          ? (activeLibrary.config?.ingestionStorage as { connectionString?: string })!.connectionString
          : '',
        ingestionContainerName: typeof (activeLibrary.config?.ingestionStorage as { containerName?: string })?.containerName === 'string'
          ? (activeLibrary.config?.ingestionStorage as { containerName?: string })!.containerName
          : '',
      })

      // Initiale Facetten für Vergleich nach onSubmit merken
      setInitialFacets(facetsArray.map((f: { metaKey?: string; type?: string }) => ({
        metaKey: typeof f.metaKey === 'string' ? f.metaKey : '',
        type: typeof f.type === 'string' ? f.type : undefined,
      })))
    }
  }, [activeLibrary, form, t, defaultEmbeddings])

  // Thumbnail-Statistiken laden
  const loadThumbnailStats = useCallback(async () => {
    if (!activeLibrary) return

    setIsLoadingStats(true)
    setStatsError(null)

    try {
      const [thumbResponse, variantResponse] = await Promise.all([
        fetch(`/api/library/${encodeURIComponent(activeLibrary.id)}/repair-thumbnails`),
        fetch(`/api/library/${encodeURIComponent(activeLibrary.id)}/repair-thumbnails?type=variants`),
      ])

      // Kein stiller Fallback: eine 500 hiess frueher "Keine Statistik
      // verfuegbar" — der Fehler muss sichtbar sein.
      if (thumbResponse.ok) {
        const data = await thumbResponse.json()
        setThumbnailStats(data)
      } else {
        setStatsError(`Statistik fehlgeschlagen (HTTP ${thumbResponse.status})`)
      }

      if (variantResponse.ok) {
        const data = await variantResponse.json()
        setVariantStats(data)
      } else {
        setStatsError(`Metadaten-Statistik fehlgeschlagen (HTTP ${variantResponse.status})`)
      }
    } catch (error) {
      console.error('Fehler beim Laden der Statistiken:', error)
      setStatsError(error instanceof Error ? error.message : 'Unbekannter Fehler')
    } finally {
      setIsLoadingStats(false)
    }
  }, [activeLibrary])

  // Statistiken beim Laden der Library abrufen
  useEffect(() => {
    if (activeLibrary) {
      loadThumbnailStats()
    }
  }, [activeLibrary, loadThumbnailStats])

  // Thumbnail-Reparatur starten
  const handleRepairThumbnails = useCallback(async () => {
    if (!activeLibrary || isRepairingThumbnails) return

    setIsRepairingThumbnails(true)
    setRepairProgress(0)
    setRepairTotal(thumbnailStats?.missingThumbnails || 0)

    try {
      const response = await fetch(`/api/library/${encodeURIComponent(activeLibrary.id)}/repair-thumbnails`, {
        method: 'POST',
      })

      if (!response.ok) {
        throw new Error(`Fehler: ${response.status}`)
      }

      const reader = response.body?.getReader()
      const decoder = new TextDecoder()

      if (!reader) {
        throw new Error('Kein Stream-Reader verfügbar')
      }

      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const event = JSON.parse(line.slice(6))

              if (event.type === 'progress') {
                setRepairProgress(event.current)
                setRepairTotal(event.total)

                if (event.status === 'completed') {
                  toast({
                    title: 'Reparatur abgeschlossen',
                    description: event.message || `${event.total} Thumbnails verarbeitet`,
                  })
                  loadThumbnailStats()
                }
              } else if (event.type === 'error') {
                toast({
                  title: 'Fehler bei der Reparatur',
                  description: typeof event.error === 'string' ? event.error : 'Unbekannter Fehler',
                  variant: 'destructive',
                })
              }
            } catch (err) {
              // H7-Fix: SSE-Event JSON-Parse-Fehler — defensives Fallback, kein User-Impact
              console.debug('[ChatForm] SSE-Event JSON-Parse-Fehler (Reparatur):', err)
            }
          }
        }
      }
    } catch (error) {
      console.error('Fehler bei der Thumbnail-Reparatur:', error)
      toast({
        title: 'Fehler',
        description: error instanceof Error ? error.message : 'Unbekannter Fehler',
        variant: 'destructive',
      })
    } finally {
      setIsRepairingThumbnails(false)
    }
  }, [activeLibrary, isRepairingThumbnails, thumbnailStats?.missingThumbnails, loadThumbnailStats])

  // Thumbnail-Regenerierung starten
  const handleRegenerateThumbnails = useCallback(async () => {
    if (!activeLibrary || isRegeneratingThumbnails) return

    setIsRegeneratingThumbnails(true)
    setRegenerateProgress(0)
    setRegenerateTotal(thumbnailStats?.withCoverImage || 0)

    try {
      const response = await fetch(`/api/library/${encodeURIComponent(activeLibrary.id)}/repair-thumbnails?regenerate=true`, {
        method: 'POST',
      })

      if (!response.ok) {
        throw new Error(`Fehler: ${response.status}`)
      }

      const reader = response.body?.getReader()
      if (reader) {
        const decoder = new TextDecoder()
        let buffer = ''

        while (true) {
          const { done, value } = await reader.read()
          if (done) break

          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() || ''

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              try {
                const event = JSON.parse(line.slice(6))
                if (event.type === 'progress') {
                  setRegenerateProgress(event.current || 0)
                  setRegenerateTotal(event.total || 0)
                  // Die Route sendet 'progress' mit status='completed' —
                  // ein eigenes 'complete'-Event gab es nie (Toast kam nie).
                  if (event.status === 'completed') {
                    toast({
                      title: 'Regenerierung abgeschlossen',
                      description: event.message || `${event.total} Thumbnails neu berechnet`,
                    })
                    loadThumbnailStats()
                  }
                } else if (event.type === 'error') {
                  toast({
                    title: 'Fehler bei der Regenerierung',
                    description: typeof event.error === 'string' ? event.error : 'Unbekannter Fehler',
                    variant: 'destructive',
                  })
                }
              } catch (err) {
                // H8-Fix: SSE-Event JSON-Parse-Fehler — defensives Fallback, kein User-Impact
                console.debug('[ChatForm] SSE-Event JSON-Parse-Fehler (Regenerierung):', err)
              }
            }
          }
        }
      }
    } catch (error) {
      console.error('Fehler bei der Thumbnail-Regenerierung:', error)
      toast({
        title: 'Fehler',
        description: error instanceof Error ? error.message : 'Unbekannter Fehler',
        variant: 'destructive',
      })
    } finally {
      setIsRegeneratingThumbnails(false)
    }
  }, [activeLibrary, isRegeneratingThumbnails, thumbnailStats?.withCoverImage, loadThumbnailStats])

  // Variant-Reparatur starten
  const handleRepairVariants = useCallback(async () => {
    if (!activeLibrary || isRepairingVariants) return

    setIsRepairingVariants(true)

    try {
      const response = await fetch(`/api/library/${encodeURIComponent(activeLibrary.id)}/repair-thumbnails?type=variants`, {
        method: 'POST',
      })

      if (!response.ok) {
        throw new Error(`Fehler: ${response.status}`)
      }

      const result = await response.json()

      toast({
        title: 'Variant-Reparatur abgeschlossen',
        description: `${result.repairedOriginals} Originals, ${result.repairedThumbnails} Thumbnails repariert`,
      })

      loadThumbnailStats()
    } catch (error) {
      console.error('Fehler bei der Variant-Reparatur:', error)
      toast({
        title: 'Fehler',
        description: error instanceof Error ? error.message : 'Unbekannter Fehler',
        variant: 'destructive',
      })
    } finally {
      setIsRepairingVariants(false)
    }
  }, [activeLibrary, isRepairingVariants, loadThumbnailStats])

  // Formular absenden
  async function onSubmit(data: ChatFormValues) {
    setIsLoading(true)
    try {
      if (!activeLibrary) throw new Error(t('settings.chatForm.noLibrarySelected'))

      const {
        ingestionStorageUseCustom,
        ingestionConnectionString,
        ingestionContainerName,
        ...chatFormRest
      } = data

      const chatConfig = {
        ...chatFormRest,
        // Liste des Formulars → Record; leer = {} (ersetzt den alten Stand, statt ihn still zu behalten)
        antwortregelnVarianten: variantenAlsRecord(data.antwortregelnVarianten ?? []),
        models: data.chatLlmModel?.trim()
          ? { ...activeLibrary.config?.chat?.models, chat: data.chatLlmModel.trim() }
          : activeLibrary.config?.chat?.models,
      }
      delete (chatConfig as Record<string, unknown>).chatLlmModel

      const ingestionStorage = {
        useCustomConfig: ingestionStorageUseCustom ?? false,
        connectionString:
          ingestionConnectionString ||
          activeLibrary.config?.ingestionStorage?.connectionString ||
          '',
        containerName:
          ingestionContainerName ||
          activeLibrary.config?.ingestionStorage?.containerName ||
          '',
      }

      // F11: Konsistenz Inhaltstyp ↔ Vorlage beim Typ-Wechsel sicherstellen.
      // Eine fest gewaehlte Standard-Vorlage eines ANDEREN Typs wird auf
      // 'Automatisch' ('') zurueckgesetzt; Experten-Vorlagen bleiben mit
      // Warnhinweis bestehen.
      const prevViewType = (activeLibrary.config?.chat as { gallery?: { detailViewType?: string } } | undefined)
        ?.gallery?.detailViewType ?? 'book'
      const nextViewType = (data.gallery as { detailViewType?: string } | undefined)?.detailViewType ?? 'book'
      // Bestehende Secretary-Service-Config (bereits korrekt typisiert) festhalten,
      // damit beim Template-Reset die Pflichtfelder (apiUrl/apiKey) erhalten bleiben
      // und der Typ nicht auf Record<string, unknown> aufgeweitet wird.
      const existingSecretary = activeLibrary.config?.secretaryService
      const currentTemplate = (existingSecretary?.template ?? '').trim()
      let secretaryServiceUpdate: NonNullable<typeof existingSecretary> | undefined
      let templateNotice: { title: string; description: string } | undefined
      // existingSecretary im Guard mitpruefen: currentTemplate !== '' impliziert es zwar
      // zur Laufzeit, aber TypeScript braucht das explizite Narrowing.
      if (nextViewType !== prevViewType && currentTemplate !== '' && existingSecretary) {
        const { isBuiltinDefaultTemplateName, getDefaultTemplateNameForViewType } = await import(
          '@/lib/templates/default-templates'
        )
        if (
          isBuiltinDefaultTemplateName(currentTemplate) &&
          currentTemplate.toLowerCase() !== getDefaultTemplateNameForViewType(nextViewType).toLowerCase()
        ) {
          secretaryServiceUpdate = {
            ...existingSecretary,
            template: '',
          }
          templateNotice = {
            title: 'Vorlage umgestellt',
            description: `Die Vorlage folgt jetzt automatisch dem neuen Inhaltstyp „${nextViewType}“.`,
          }
        } else if (!isBuiltinDefaultTemplateName(currentTemplate)) {
          templateNotice = {
            title: 'Experten-Vorlage prüfen',
            description: `Die Vorlage „${currentTemplate}“ bleibt aktiv — bitte unter Erweitert prüfen, ob sie zum Inhaltstyp „${nextViewType}“ passt.`,
          }
        }
      }

      const response = await fetch(`/api/libraries/${encodeURIComponent(activeLibrary.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: activeLibrary.id,
          config: {
            chat: chatConfig,
            ingestionStorage,
            ...(secretaryServiceUpdate ? { secretaryService: secretaryServiceUpdate } : {}),
          },
        }),
      })
      const respJson = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(`${t('settings.chatForm.errorSaving')} ${respJson?.error || response.statusText}`)

      const updatedLibraries = libraries.map(lib => lib.id === activeLibrary.id
        ? {
            ...lib,
            config: {
              ...lib.config,
              chat: chatConfig,
              ingestionStorage,
              ...(secretaryServiceUpdate ? { secretaryService: secretaryServiceUpdate } : {}),
            },
          }
        : lib)
      setLibraries(updatedLibraries)

      toast({ title: t('settings.chatForm.saved'), description: `Library: ${activeLibrary.label}` })
      if (templateNotice) toast(templateNotice)

      // Prüfe ob Array-Facetten vorhanden sind oder geändert wurden
      const newFacets = data.gallery?.facets || []
      const hasArrayFacets = newFacets.some((f: { type?: string }) => f.type === 'string[]')

      const arrayFacetsChanged = hasArrayFacets && (
        initialFacets.length !== newFacets.length ||
        newFacets.some((f: { metaKey?: string; type?: string }, idx: number) => {
          const oldFacet = initialFacets[idx]
          return !oldFacet || oldFacet.metaKey !== f.metaKey || oldFacet.type !== f.type
        })
      )

      if (hasArrayFacets || arrayFacetsChanged) {
        try {
          const libraryForIndex = {
            ...activeLibrary,
            transcription: (activeLibrary as unknown as Library).transcription || { provider: 'local' as const, enabled: false },
          } as Library
          const indexDef = buildVectorSearchIndexDefinitionForLibrary(libraryForIndex)
          const collection = getCollectionNameForLibrary(libraryForIndex)

          setCollectionName(collection)
          setIndexDefinition(JSON.stringify(indexDef, null, 2))
          setShowIndexDialog(true)
        } catch (error) {
          console.error('Fehler beim Generieren der Index-Definition:', error)
        }
      }
    } catch (error) {
      console.error('Fehler beim Speichern der Chat-Einstellungen:', error)
      toast({
        title: t('settings.chatForm.error'),
        description: error instanceof Error ? error.message : t('settings.chatForm.unknownError'),
        variant: "destructive",
      })
    } finally {
      setIsLoading(false)
    }
  }

  return {
    form,
    activeLibrary,
    isLoading,
    showIndexDialog,
    setShowIndexDialog,
    showSearchIndexDialog,
    setShowSearchIndexDialog,
    indexDefinition,
    collectionName,
    initialFacets,
    thumbnailStats,
    isRepairingThumbnails,
    repairProgress,
    repairTotal,
    isRegeneratingThumbnails,
    regenerateProgress,
    regenerateTotal,
    variantStats,
    isRepairingVariants,
    isLoadingStats,
    statsError,
    azureIngestionCustom,
    azureContainerWatched,
    defaultEmbeddings,
    loadThumbnailStats,
    handleRepairThumbnails,
    handleRegenerateThumbnails,
    handleRepairVariants,
    onSubmit,
  }
}
