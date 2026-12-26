/**
 * @fileoverview Vector Repository - MongoDB Repository for Vector Search
 * 
 * @description
 * Repository for managing vectors in MongoDB using Atlas Vector Search.
 * Handles CRUD operations for vectors, supports vector search queries with filtering,
 * and manages meta-documents (kind: 'meta') alongside chunk vectors (kind: 'chunk').
 * Uses per-library collection strategy for data isolation.
 *
 * Welle P6 (Plan `library-lebenszyklus` §11.10): Die oeffentlichen Funktionen
 * bekommen den `IndexOrt` und Filter als Beschreibung (`index-filter.ts`) und
 * waehlen ueber `waehleIndex` zwischen MongoDB (Funktionen `…Mongo` hier,
 * Abfragen unveraendert) und SQL (`index-sql-*.ts`).
 * 
 * @module chat
 * 
 * @exports
 * - getVectorCollectionName: Gets collection name for library
 * - getVectorCollection: Gets collection with indexes
 * - upsertVectors: Batch upsert of vectors
 * - upsertVectorMeta: Upsert meta-document (kind: 'meta')
 * - queryVectors: Vector search query with filtering
 * - deleteVectorsByFileId: Delete vectors by fileId
 * - findDocs: Find meta-documents (for gallery)
 * - aggregateFacets: Aggregate facets from meta-documents
 * 
 * @usedIn
 * - src/lib/chat/ingestion-service.ts: Ingestion service uses repository
 * - src/lib/chat/retrievers/chunks.ts: Retriever uses vector search
 * - src/app/api/chat: Chat API routes may use repository
 * 
 * @dependencies
 * - @/lib/mongodb-service: MongoDB connection and collection access
 * - @/lib/chat/config: Config utilities for dimensions
 * - @/types/library: Library type definitions
 * - mongodb: MongoDB driver types
 */

import 'server-only'
import type { Collection, Document } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'
import type { Library } from '@/types/library'
import type { FacetDef } from '@/lib/chat/dynamic-facets'
import { parseFacetDefs } from '@/lib/chat/dynamic-facets'
import { getEmbeddingModelForLibrary } from '@/lib/chat/config'
import { FileLogger } from '@/lib/debug/logger'
import { convertMongoDocToDocCardMeta, type MongoDocForConversion } from './doc-meta-formatter'
import type { DocCardMeta } from '@ks/contracts'
import { waehleSterneStages } from './source-user-states-count'
import { buildCommentLookupStages } from './source-comments-mongo'
import { buildColumnSortStages, type GalleryColumnSortSpec } from '@/lib/documents/column-sort'
import { vectorSearchFilterAus } from './vector-search-filter'
import { publicationStatusAus, setChunkPublicationStatus } from './chunk-publication-status'
import { f, type IndexAuswahl, type IndexFilter } from './index-filter'
import { auswahlInMongo, inMongoFilter } from './index-filter-mongo'
import { indexLesen, indexSchreiben, mongoSammlung, waehleIndex, type IndexOrt } from './index-ort'
import { indexWeb, indexWebSchreiben } from './index-web'
import { setzeMetaDokument } from './index-meta-schreiben'
import { galerieZeilenSql, kurztitelListeSql } from './index-sql-galerie'
import { gruppenFilter, gruppenSchluesselSql } from './index-sql-gruppen'
import { hebeUrheberFelder } from '@/lib/urheberschaft/felder'
import { ansichtsTypenSql, facettenSql } from './index-sql-facetten'
import { vektorSucheSql } from './index-sql-vektoren'
import { pruefeIndexDimension } from './vektor-index-dimension'

/**
 * Konstante für den Vector Search Index-Namen.
 * Wird in allen Vector Search Operationen verwendet.
 */
export const VECTOR_SEARCH_INDEX_NAME = 'vector_search_idx'

const colCache = new Map<string, Collection<Document>>()
/**
 * Collections, deren Index-Setup (Basis-Indizes + Vector Search Index) in
 * diesem Prozess gelaufen ist. Bewusst getrennt von `colCache`: den fuellt
 * auch `getCollectionOnly()` auf reinen Lesepfaden (Galerie, Docs). Hing das
 * Setup an `colCache`, bekam eine neue Library, deren Galerie vor dem ersten
 * Ingest gelesen wurde, nie einen Suchindex (Befund 16.10.2026: sechs
 * Collections in Prod ohne `vector_search_idx`, Story-Modus ohne Treffer).
 */
/** Sammlung → Dimension, mit der das Index-Setup in diesem Prozess gelaufen ist. */
const vectorSetupDone = new Map<string, number>()
const ensuredIndexKeys = new Set<string>()
// Cache für Index-Erstellung in findDocs, um wiederholte Index-Checks zu vermeiden
const ensuredIndexesForCollections = new Set<string>()

/**
 * Leert den Cache für einen Vector Search Index.
 * Wird verwendet, wenn ein Index gelöscht wurde und neu erstellt werden soll.
 * @param libraryKey Collection-Name
 */
export function clearVectorSearchIndexCache(libraryKey: string): void {
  // Schluessel tragen die Dimension (vektorIndexCacheKey) — alle Dimensionen der Sammlung leeren.
  const praefix = `${libraryKey}::${VECTOR_SEARCH_INDEX_NAME}::`
  for (const key of [...ensuredIndexKeys]) {
    if (key.startsWith(praefix)) ensuredIndexKeys.delete(key)
  }
  // Setup-Marke ebenfalls leeren, damit getVectorCollection() das Index-Setup
  // erneut ausfuehrt.
  vectorSetupDone.delete(libraryKey)
  colCache.delete(libraryKey)
}

/** Cache-Schluessel des Vektor-Suchindex — mit Dimension, damit eine geaenderte Konfiguration neu prueft. */
function vektorIndexCacheKey(libraryKey: string, dimension: number): string {
  return `${libraryKey}::${VECTOR_SEARCH_INDEX_NAME}::${dimension}`
}

/**
 * Vector-Dokument Interface
 */
export interface VectorDocument {
  _id: string
  kind: 'meta' | 'chunk' | 'chapterSummary'
  libraryId: string
  user: string
  fileId: string
  fileName?: string
  // Für chunks/chapterSummary
  chunkIndex?: number
  text?: string
  embedding?: number[]
  headingContext?: string
  startChar?: number
  endChar?: number
  // Für meta
  title?: string
  shortTitle?: string
  slug?: string
  summary?: string
  teaser?: string
  chapters?: Array<{
    index: number
    id: string
    title: string
    summary: string
    chunkCount: number
  }>
  chaptersCount?: number
  chunkCount?: number
  docMetaJson?: Record<string, unknown>
  // Facetten-Metadaten (für Filterung)
  year?: number
  authors?: string[]
  region?: string
  docType?: string
  source?: string
  tags?: string[]
  topics?: string[]
  track?: string
  speakers?: string[]
  date?: string
  // Metadata
  upsertedAt: string
  [key: string]: unknown
}

/**
 * Query Match Result
 */
export interface QueryMatch {
  id: string
  score: number
  metadata: Record<string, unknown>
}

/**
 * Validiert die Embedding-Dimension.
 * @param dimension Die zu validierende Dimension
 * @throws Error wenn Dimension ungültig ist
 */
function validateDimension(dimension: number): void {
  if (!dimension || dimension <= 0) {
    throw new Error(`Ungültige Dimension: ${dimension}. Dimension muss eine positive Zahl sein.`)
  }
}

/**
 * Validiert das Library-Objekt.
 * @param library Das zu validierende Library-Objekt
 * @throws Error wenn Library ungültig ist
 */
function validateLibrary(library: Library): void {
  if (!library) {
    throw new Error('Library muss angegeben sein')
  }
}

/**
 * Ermittelt den MongoDB Collection-Namen für Vektoren einer Library.
 * Verwendet den Wert aus der Config (deterministisch).
 * @param library Die Library mit Config
 * @returns Der Collection-Name
 * @throws Error wenn collectionName nicht in Config vorhanden ist
 */
export function getVectorCollectionName(library: Library): string {
  const collectionName = library.config?.chat?.vectorStore?.collectionName
  if (!collectionName || collectionName.trim().length === 0) {
    throw new Error(
      `Collection-Name nicht in Config gefunden für Library ${library.id}. ` +
      `Die Library muss migriert werden. Bitte Library einmal laden, um automatische Migration auszulösen.`
    )
  }
  // Für Vektoren: Prefix "vectors__" statt "doc_meta__"
  // Aber wir verwenden die gleiche Collection wie doc_meta (alles in einer Collection)
  return collectionName
}

/**
 * Holt die Vector Collection mit automatischem Index-Setup.
 * @param libraryKey Collection-Name
 * @param dimension Embedding-Dimension (MUSS explizit angegeben sein)
 * @param library Library-Objekt für dynamische Index-Definition basierend auf Facetten (MUSS vorhanden sein)
 * @returns Collection
 * @throws Error wenn Dimension oder Library nicht angegeben sind
 */
/**
 * Holt Collection ohne Index-Setup (nur für reine Lese-/Schreib-Operationen).
 * WICHTIG: Verwende diese Funktion nur, wenn kein Index-Setup benötigt wird.
 * Für Index-Setup verwende getVectorCollection() mit dimension und library.
 * @param libraryKey Collection-Name
 * @returns Collection
 */
export async function getCollectionOnly(libraryKey: string): Promise<Collection<Document>> {
  if (colCache.has(libraryKey)) {
    return colCache.get(libraryKey) as Collection<Document>
  }
  
  const col = await getCollection<Document>(libraryKey)
  colCache.set(libraryKey, col)
  return col
}

/**
 * Holt die Vector Collection mit automatischem Index-Setup.
 * @param libraryKey Collection-Name
 * @param dimension Embedding-Dimension (MUSS explizit angegeben sein)
 * @param library Library-Objekt für dynamische Index-Definition basierend auf Facetten (MUSS vorhanden sein)
 * @returns Collection
 * @throws Error wenn Dimension oder Library nicht angegeben sind
 */
export async function getVectorCollection(
  libraryKey: string,
  dimension: number,
  library: Library
): Promise<Collection<Document>> {
  validateDimension(dimension)
  validateLibrary(library)

  const col = await getCollectionOnly(libraryKey)
  // Welle Q1-Sichtbarkeit: je Dimension merken — aendert sich die Konfiguration
  // im laufenden Prozess, wird der Index erneut gegen sie geprueft.
  if (vectorSetupDone.get(libraryKey) === dimension) {
    return col
  }

  try {
    // Basis-Indizes für häufig verwendete Felder
    await Promise.all([
      // Index auf kind für schnelle Trennung zwischen meta/chunk/chapterSummary
      col.createIndex({ kind: 1 }, { name: 'kind' }),
      // Index auf fileId für Lookups
      col.createIndex({ fileId: 1 }, { name: 'fileId' }),
      // Index auf libraryId (falls mehrere Libraries in einer Collection)
      col.createIndex({ libraryId: 1 }, { name: 'libraryId' }),
      // Index auf user für Filterung
      col.createIndex({ user: 1 }, { name: 'user' }),
      // Verbund-Index für häufige Queries
      col.createIndex({ kind: 1, libraryId: 1, user: 1 }, { name: 'kind_libraryId_user' }),
      col.createIndex({ fileId: 1, kind: 1 }, { name: 'fileId_kind' }),
      // Index auf upsertedAt für Sortierung
      col.createIndex({ upsertedAt: -1 }, { name: 'upsertedAt_desc' }),
    ])
  } catch {
    // Ignoriere Fehler bei Index-Erstellung (können bereits existieren)
  }
  
  // Vector Search Index erstellen mit expliziter Dimension und Library
  await ensureVectorSearchIndex(col, libraryKey, dimension, library)

  vectorSetupDone.set(libraryKey, dimension)
  return col
}

/**
 * Prüft ob der Vector Search Index existiert durch Test-Query.
 * @param col Collection
 * @param dimension Embedding-Dimension (MUSS explizit angegeben sein)
 * @returns true wenn Index existiert und funktionsfähig ist
 * @throws Error wenn Dimension nicht angegeben ist oder Test fehlschlägt
 */
async function checkIndexExists(
  col: Collection<Document>,
  dimension: number
): Promise<boolean> {
  validateDimension(dimension)
  
  const indexName = VECTOR_SEARCH_INDEX_NAME
  
  let gefunden: unknown
  try {
    // Versuche Index-Liste zu holen (präferierte Methode)
    const indexes = await col.listSearchIndexes().toArray()
    const names = indexes.map((idx: { name?: string }) => idx.name ?? '(unnamed)')
    gefunden = indexes.find((idx: { name: string }) => idx.name === indexName)
    console.log(`[vector-repo] listSearchIndexes Ergebnis: ${indexes.length} Index(es) für Collection "${col.collectionName}": [${names.join(', ')}]`)
    console.log(`[vector-repo] checkIndexExists via listSearchIndexes: ${gefunden ? 'gefunden' : 'nicht gefunden'} für Index "${indexName}"`)
  } catch (listError) {
    // Fallback: Test-Query wenn listSearchIndexes nicht verfügbar (z. B. M0-Cluster)
    const err = listError as { message?: string; code?: number; codeName?: string; name?: string }
    console.log(
      `[vector-repo] listSearchIndexes nicht verfügbar (z. B. M0/Flex), verwende Fallback:`,
      err.message ?? String(listError),
      err.code != null ? `code=${err.code}` : '',
      err.codeName ? `codeName=${err.codeName}` : ''
    )
    try {
      // Hole ein existierendes Dokument mit Embedding für Test
      const sampleDoc = await col.findOne(
        { embedding: { $exists: true, $type: 'array' } },
        { projection: { embedding: 1 } }
      ) as { embedding?: number[] } | null
      
      if (!sampleDoc?.embedding || !Array.isArray(sampleDoc.embedding) || sampleDoc.embedding.length === 0) {
        // Kein Dokument mit Embedding gefunden - kann nicht testen, aber Index könnte trotzdem existieren
        // In diesem Fall geben wir false zurück, damit der Index erstellt wird
        console.log(`[vector-repo] Kein Dokument mit Embedding gefunden für Index-Test - nehme an Index existiert nicht`)
        return false
      }
      
      // Prüfe ob Dimension übereinstimmt
      if (sampleDoc.embedding.length !== dimension) {
        console.warn(`[vector-repo] Dimension-Mismatch: Dokument hat ${sampleDoc.embedding.length} Dimensionen, erwartet ${dimension}`)
        return false
      }
      
      // Test-Query mit echtem Embedding
      await col.aggregate([
        {
          $vectorSearch: {
            index: indexName,
            path: 'embedding',
            queryVector: sampleDoc.embedding,
            numCandidates: 1,
            limit: 1,
          },
        },
      ]).toArray()
      
      console.log(`[vector-repo] checkIndexExists via Test-Query: Index existiert`)
      return true
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error)
      
      // Prüfe ob Fehler wegen fehlendem Index ist
      if (errorMsg.includes('index') && (errorMsg.includes('not found') || errorMsg.includes('does not exist'))) {
        console.log(`[vector-repo] checkIndexExists via Test-Query: Index existiert nicht (Fehler: ${errorMsg})`)
        return false
      }
      
      // Andere Fehler: Index existiert möglicherweise, aber Test schlägt fehl
      console.warn(`[vector-repo] Index-Prüfung fehlgeschlagen: ${errorMsg}`)
      throw new Error(`Index-Prüfung fehlgeschlagen: ${errorMsg}`)
    }
  }
  if (!gefunden) return false
  // Welle Q1-Sichtbarkeit: Name allein reicht nicht — ein Index mit anderer
  // Dimension nimmt die neuen Vektoren nicht auf (Befund 20.12.2026).
  pruefeIndexDimension({ index: gefunden, erwartet: dimension, collectionName: col.collectionName })
  return true
}

/**
 * Prüft die Vector Search Index-Definition und gibt Details zurück.
 * Versucht die tatsächliche Definition aus MongoDB zu holen, falls nicht verfügbar wird die erwartete Definition zurückgegeben.
 * @param libraryKey Collection-Name
 * @param dimension Embedding-Dimension (MUSS explizit angegeben sein)
 * @param library Library-Objekt für dynamische Index-Definition (MUSS vorhanden sein)
 * @returns Index-Definition oder null wenn nicht gefunden
 * @throws Error wenn Dimension oder Library nicht angegeben sind
 */
export async function getVectorSearchIndexDefinition(
  libraryKey: string,
  dimension: number,
  library: Library
): Promise<{ name: string; definition: unknown; status?: string; isActualDefinition?: boolean } | null> {
  validateDimension(dimension)
  validateLibrary(library)
  
  const indexName = VECTOR_SEARCH_INDEX_NAME
  // Verwende getCollectionOnly() da wir nur prüfen, nicht erstellen
  const col = await getCollectionOnly(libraryKey)
  
  const exists = await checkIndexExists(col, dimension)
  if (!exists) {
    return null
  }
  
  // Versuche tatsächliche Index-Definition von MongoDB zu holen
  let actualDefinition: unknown | null = null
  let status: string | undefined = 'ACTIVE'
  
  try {
    const indexes = await col.listSearchIndexes().toArray()
    const index = indexes.find((idx: { name: string }) => idx.name === indexName)
    if (index) {
      status = (index as { status?: string }).status || 'ACTIVE'
      // Prüfe ob Definition im Index-Objekt vorhanden ist
      // MongoDB Atlas Search gibt möglicherweise 'latestDefinition' oder 'definition' zurück
      const indexWithDef = index as { 
        status?: string
        latestDefinition?: { mappings?: unknown }
        definition?: { mappings?: unknown }
        [key: string]: unknown // Für zusätzliche Felder
      }
      if (indexWithDef.latestDefinition) {
        actualDefinition = indexWithDef.latestDefinition
        console.log(`[vector-repo] Index-Definition von MongoDB geholt für Collection "${libraryKey}" (latestDefinition)`)
      } else if (indexWithDef.definition) {
        actualDefinition = indexWithDef.definition
        console.log(`[vector-repo] Index-Definition von MongoDB geholt für Collection "${libraryKey}" (definition)`)
      } else {
        // Versuche über db.command() die vollständige Definition zu holen
        try {
          const db = col.db
          const result = await db.command({
            listSearchIndexes: col.collectionName,
          }) as { indexes?: Array<{ name: string; latestDefinition?: unknown; definition?: unknown }> }
          
          const fullIndex = result.indexes?.find((idx) => idx.name === indexName)
          if (fullIndex?.latestDefinition) {
            actualDefinition = fullIndex.latestDefinition
            console.log(`[vector-repo] Index-Definition von MongoDB geholt für Collection "${libraryKey}" (via db.command, latestDefinition)`)
          } else if (fullIndex?.definition) {
            actualDefinition = fullIndex.definition
            console.log(`[vector-repo] Index-Definition von MongoDB geholt für Collection "${libraryKey}" (via db.command, definition)`)
          }
        } catch (cmdError) {
          console.warn(`[vector-repo] Konnte Index-Definition nicht über db.command() holen für Collection "${libraryKey}":`, cmdError instanceof Error ? cmdError.message : String(cmdError))
        }
      }
    } else {
      console.warn(`[vector-repo] Index "${indexName}" nicht in Index-Liste gefunden für Collection "${libraryKey}"`)
    }
  } catch (error) {
    // listSearchIndexes nicht verfügbar oder Fehler - verwende Fallback
    console.warn(`[vector-repo] Konnte Index-Definition nicht von MongoDB holen für Collection "${libraryKey}":`, error instanceof Error ? error.message : String(error))
  }
  
  // Falls keine tatsächliche Definition gefunden, verwende erwartete Definition
  if (!actualDefinition) {
    const { buildVectorSearchIndexDefinition } = await import('@/lib/chat/vector-search-index')
    const expectedDefinition = buildVectorSearchIndexDefinition(library, dimension)
    return {
      name: indexName,
      definition: expectedDefinition.definition,
      status,
      isActualDefinition: false, // Kennzeichnung dass es die erwartete Definition ist
    }
  }
  
  return {
    name: indexName,
    definition: actualDefinition,
    status,
    isActualDefinition: true, // Kennzeichnung dass es die tatsächliche Definition ist
  }
}

/**
 * Prüft ob der Vector Search Index bereit ist (nicht im INITIAL_SYNC Status).
 * @param libraryKey Collection-Name
 * @param dimension Embedding-Dimension (MUSS explizit angegeben sein)
 * @param library Library-Objekt für dynamische Index-Definition (MUSS vorhanden sein)
 * @returns true wenn Index bereit ist, false wenn nicht bereit oder nicht gefunden
 */
export async function isVectorSearchIndexReady(
  libraryKey: string,
  dimension: number,
  library: Library
): Promise<{ ready: boolean; status?: string; message?: string }> {
  validateDimension(dimension)
  validateLibrary(library)
  
  try {
    const indexDef = await getVectorSearchIndexDefinition(libraryKey, dimension, library)
    if (!indexDef) {
      return { ready: false, message: 'Index nicht gefunden' }
    }
    
    const status = indexDef.status
    // Index-Status: 'ACTIVE' oder 'READY' = bereit, 'INITIAL_SYNC' = wird gerade indiziert, 'FAILED' = Fehler
    // MongoDB Atlas Vector Search gibt sowohl 'ACTIVE' als auch 'READY' zurück, wenn der Index bereit ist
    if (status === 'ACTIVE' || status === 'READY') {
      return { ready: true, status }
    } else if (status === 'INITIAL_SYNC') {
      return { ready: false, status, message: 'Index wird gerade indiziert, bitte warten...' }
    } else if (status === 'FAILED') {
      return { ready: false, status, message: 'Index-Erstellung fehlgeschlagen' }
    } else {
      return { ready: false, status, message: `Index-Status: ${status || 'unbekannt'}` }
    }
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error)
    console.error(`[vector-repo] Fehler beim Prüfen des Index-Status: ${errorMsg}`)
    return { ready: false, message: `Fehler: ${errorMsg}` }
  }
}

/**
 * Erstellt oder aktualisiert den Vector Search Index.
 * @param col Collection
 * @param libraryKey Collection-Name (für Cache-Key)
 * @param dimension Embedding-Dimension (MUSS explizit angegeben sein)
 * @param library Library-Objekt für dynamische Index-Definition (MUSS vorhanden sein)
 * @throws Error wenn Dimension oder Library nicht angegeben sind
 */
async function ensureVectorSearchIndex(
  col: Collection<Document>,
  libraryKey: string,
  dimension: number,
  library: Library
): Promise<void> {
  validateDimension(dimension)
  validateLibrary(library)
  
  const indexName = VECTOR_SEARCH_INDEX_NAME
  const cacheKey = vektorIndexCacheKey(libraryKey, dimension)
  
  if (ensuredIndexKeys.has(cacheKey)) {
    console.log(`[vector-repo] Cache-Hit: Index "${indexName}" bereits im Cache für Collection "${libraryKey}"`)
    return // Bereits erstellt
  }
  
  try {
    const db = col.db
    
    // Prüfe ob Index bereits existiert
    console.log(`[vector-repo] Prüfe ob Index "${indexName}" existiert für Collection "${libraryKey}"`)
    const indexExists = await checkIndexExists(col, dimension)
    console.log(`[vector-repo] Index-Existenz-Prüfung: ${indexExists ? 'existiert' : 'existiert nicht'} für Collection "${libraryKey}"`)
    
    if (!indexExists) {
      // Erstelle Vector Search Index über MongoDB Atlas Search API
      // Verwende dynamische Index-Definition basierend auf Facetten-Config
      const { buildVectorSearchIndexDefinition } = await import('@/lib/chat/vector-search-index')
      const indexDefinition = buildVectorSearchIndexDefinition(library, dimension)
      
      console.log(`[vector-repo] Erstelle Vector Search Index für Library "${library.id}" mit ${parseFacetDefs(library).length} Facetten (Dimension: ${dimension})`)
      
      const createCommand = {
        createSearchIndexes: col.collectionName,
        indexes: [indexDefinition],
      }
      console.log(`[vector-repo] ========== Index anlegen: An MongoDB senden ==========`)
      console.log(`[vector-repo] Datenbank: "${db.databaseName}", Collection: "${col.collectionName}"`)
      console.log(`[vector-repo] Befehl: createSearchIndexes (Atlas Search API)`)
      console.log(`[vector-repo] Payload (indexes):`, JSON.stringify(createCommand.indexes, null, 2))
      console.log(`[vector-repo] ============================================================`)
      
      try {
        const result = (await db.command(createCommand)) as {
          ok?: number
          indexesCreated?: Array<{ id?: string; name?: string }>
          errorMessage?: string
          codeName?: string
          [key: string]: unknown
        }
        console.log(`[vector-repo] ========== Antwort von MongoDB ==========`)
        console.log(`[vector-repo] Vollständige Antwort:`, JSON.stringify(result, null, 2))
        console.log(`[vector-repo] ok=${result.ok}, indexesCreated=${result.indexesCreated?.length ?? 0}`)
        console.log(`[vector-repo] =========================================`)
        if (result.ok !== 1) {
          const msg = result.errorMessage ?? result.codeName ?? 'Unbekannter Fehler'
          console.error(`[vector-repo] createSearchIndexes lehnte ab: ok=${result.ok}, message=${msg}`)
          throw new Error(msg)
        }
        console.log(`[vector-repo] ✅ Vector Search Index "${indexName}" erfolgreich erstellt für Collection "${libraryKey}"`)
        
        // Warte länger, damit MongoDB den Index registrieren kann
        console.log(`[vector-repo] Warte 3 Sekunden, damit MongoDB den Index registrieren kann...`)
        await new Promise(resolve => setTimeout(resolve, 3000))
        
        // Prüfe nochmal, ob Index jetzt existiert
        console.log(`[vector-repo] Verifiziere Index-Existenz...`)
        const verifyExists = await checkIndexExists(col, dimension)
        if (verifyExists) {
          console.log(`[vector-repo] ✅ Index-Verifizierung erfolgreich: Index existiert jetzt für Collection "${libraryKey}"`)
        } else {
          console.warn(`[vector-repo] ⚠️ Index-Verifizierung: Index wurde erstellt, aber noch nicht gefunden für Collection "${libraryKey}" (kann einige Minuten dauern, Status: INITIAL_SYNC)`)
        }
      } catch (createError) {
        const createErrorMsg = createError instanceof Error ? createError.message : String(createError)
        const createErrorStack = createError instanceof Error ? createError.stack : undefined
        const mongoErr = createError as { code?: number; codeName?: string; name?: string }
        console.error(`[vector-repo] ========== Fehler von MongoDB (createSearchIndexes) ==========`)
        console.error(`[vector-repo] Nachricht: ${createErrorMsg}`)
        if (mongoErr.code != null) console.error(`[vector-repo] MongoDB code: ${mongoErr.code}`)
        if (mongoErr.codeName) console.error(`[vector-repo] MongoDB codeName: ${mongoErr.codeName}`)
        console.error(`[vector-repo] Kontext: DB="${db.databaseName}", Collection="${col.collectionName}", libraryKey="${libraryKey}", dimension=${dimension}`)
        if (createErrorStack) console.error(`[vector-repo] Stack:`, createErrorStack)
        console.error(`[vector-repo] ====================================================================`)
        // M0/Free und Flex unterstützen Atlas Search nicht – klare Meldung für den Nutzer
        if (
          /not allowed|Atlas tier|unsupported|getSearchIndexes|createSearchIndexes/i.test(createErrorMsg)
        ) {
          throw new Error(
            'Atlas Search (Vector Search) ist auf diesem Cluster nicht verfügbar. ' +
              'Er wird nur auf MongoDB Atlas mit kostenpflichtigem Cluster (M2 oder höher) unterstützt. ' +
              'M0-Free- und Flex-Cluster unterstützen keine Suchindizes. Bitte Cluster in Atlas auf M2+ upgraden.'
          )
        }
        throw createError
      }
    } else {
      // Index existiert bereits - hole Status für Logging
      try {
        const indexes = await col.listSearchIndexes().toArray()
        const existingIndex = indexes.find((idx: { name: string }) => idx.name === indexName)
        if (existingIndex) {
          const status = (existingIndex as { status?: string }).status || 'UNKNOWN'
          if (status === 'READY' || status === 'ACTIVE') {
            console.log(`[vector-repo] Vector Search Index "${indexName}" existiert bereits für Collection "${libraryKey}" (Status: ${status})`)
          } else {
            console.warn(`[vector-repo] ⚠️ Index-Status ist nicht READY: ${status}`)
          }
        }
      } catch {
        // listSearchIndexes nicht verfügbar - Index existiert aber (Test-Query erfolgreich)
        console.log(`[vector-repo] Vector Search Index "${indexName}" existiert bereits für Collection "${libraryKey}"`)
      }
    }
    
    ensuredIndexKeys.add(cacheKey)
    console.log(`[vector-repo] Cache gesetzt für Index "${indexName}" auf Collection "${libraryKey}"`)
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error)
    
    // Prüfe ob es ein "Index bereits vorhanden" Fehler ist
    if (errorMsg.includes('already exists') || errorMsg.includes('duplicate')) {
      console.log(`[vector-repo] Index existiert bereits (Fehlermeldung), setze Cache für Collection "${libraryKey}"`)
      ensuredIndexKeys.add(cacheKey)
      return
    }
    
    // Fehler weiterwerfen - keine stille Fehlerbehandlung mehr
    console.error(`[vector-repo] ❌ Fehler beim Erstellen des Vector Search Index für Collection "${libraryKey}":`, errorMsg)
    throw new Error(`Fehler beim Erstellen des Vector Search Index für Collection "${libraryKey}": ${errorMsg}`)
  }
}

/**
 * Batch-Upsert von Vektoren.
 * @param ort Index-Ort der Library (Welle P6)
 * @param vectors Array von Vektor-Dokumenten
 * @param dimension Embedding-Dimension (MUSS explizit angegeben sein)
 * @param library Library-Objekt (MUSS vorhanden sein)
 */
export async function upsertVectors(
  ort: IndexOrt,
  vectors: Array<Omit<VectorDocument, '_id'> & { _id: string }>,
  dimension: number,
  library: Library
): Promise<void> {
  await indexSchreiben(ort, indexWebSchreiben.upsertVectors(vectors, dimension, getEmbeddingModelForLibrary(library.config?.chat)), () => waehleIndex(ort, {
    mongodb: () => upsertVectorsMongo(mongoSammlung(ort), vectors, dimension, library),
    postgres: async (ix) => {
      validateDimension(dimension)
      pruefeVektorLaengen(vectors, dimension)
      await ix.schreibe(vectors)
    },
  }))
}

/** Kein Vektor wird gekuerzt oder aufgefuellt: falsche Laenge ist ein Fehler. */
function pruefeVektorLaengen(docs: Array<{ _id: string; embedding?: unknown }>, dimension: number): void {
  for (const d of docs) {
    if (Array.isArray(d.embedding) && d.embedding.length !== dimension) {
      throw new Error(`Vektor ${d._id}: ${d.embedding.length} Werte, die Library erwartet ${dimension}`)
    }
  }
}

async function upsertVectorsMongo(
  libraryKey: string,
  vectors: Array<Omit<VectorDocument, '_id'> & { _id: string }>,
  dimension: number,
  library: Library
): Promise<void> {
  const col = await getVectorCollection(libraryKey, dimension, library)
  
  // Batch-Upsert mit bulkWrite für bessere Performance
  const operations = vectors.map(vector => ({
    updateOne: {
      filter: { _id: vector._id } as Partial<Document>,
      update: { $set: vector },
      upsert: true,
    },
  }))
  
  // MongoDB bulkWrite unterstützt max 1000 Operationen pro Batch
  const BATCH_SIZE = 1000
  for (let i = 0; i < operations.length; i += BATCH_SIZE) {
    const batch = operations.slice(i, i + BATCH_SIZE)
    await col.bulkWrite(batch)
  }
}

/**
 * Upsert eines Meta-Dokuments (kind: 'meta').
 * @param ort Index-Ort der Library (Welle P6)
 * @param roh Meta-Dokument (ohne _id, wird automatisch generiert)
 * @param dimension Embedding-Dimension (MUSS explizit angegeben sein)
 * @param library Library-Objekt (MUSS vorhanden sein)
 */
export async function upsertVectorMeta(
  ort: IndexOrt,
  roh: Omit<VectorDocument, '_id' | 'kind'> & { fileId: string },
  dimension: number,
  library: Library
): Promise<void> {
  // Welle Z1: Urheber-Felder nie in docMetaJson (anonym lesbar), auch auf Wegen am Ingest vorbei.
  const metaDoc = hebeUrheberFelder(roh)
  const doc: VectorDocument = {
    _id: `${metaDoc.fileId}-meta`,
    kind: 'meta',
    ...metaDoc,
  } as VectorDocument
  await indexSchreiben(ort, indexWebSchreiben.upsertVectorMeta(metaDoc, dimension, getEmbeddingModelForLibrary(library.config?.chat)), () => waehleIndex(ort, {
    mongodb: async () => {
      const col = await getVectorCollection(mongoSammlung(ort), dimension, library)
      await col.updateOne(
        { _id: doc._id } as Partial<Document>,
        { $set: doc },
        { upsert: true }
      )
    },
    postgres: async (ix) => {
      validateDimension(dimension)
      pruefeVektorLaengen([doc], dimension)
      await ix.schreibe([doc])
    },
  }))
}


/**
 * Vektorsuche ueber Abschnitte und Kapitel einer Library.
 * @param ort Index-Ort der Library (Welle P6)
 * @param queryVector Query-Vektor
 * @param topK Anzahl der Ergebnisse
 * @param filter Filter-Beschreibung (`index-filter.ts`); ohne `kind` nur Abschnitte und Kapitel
 * @param dimension Embedding-Dimension der Library
 * @returns Treffer mit Score (MongoDB: `$vectorSearch`; SQL: exakte Kosinus-Suche, §11.10)
 */
// Bekannte Array-Felder, die Token-Indexe benötigen
const ARRAY_FIELDS_REQUIRING_TOKEN_INDEX = new Set([
  'authors',
  'speakers',
  'tags',
  'topics',
  'speakers_image_url',
])

/**
 * Prüft, ob ein Filter-Key ein Array-Feld ist, das einen Token-Index benötigt
 */
function requiresTokenIndex(key: string): boolean {
  return ARRAY_FIELDS_REQUIRING_TOKEN_INDEX.has(key)
}

export async function queryVectors(
  ort: IndexOrt,
  queryVector: number[],
  topK: number,
  filter: IndexFilter,
  dimension: number,
  library: Library,
  /**
   * `maxTimeMS`: hartes Server-Zeitlimit fuer die Aggregation. Ohne Limit
   * blockiert eine haengende Vector-Suche die Pool-Connection minutenlang
   * (Befund doc-neighbors 2026-07-08). Optional — Standard: kein Limit,
   * bestehende Aufrufer (Chat-Retrieval) bleiben unveraendert. Unter
   * postgres ohne Wirkung (exakte Suche, Plan §11.10).
   */
  opts?: { maxTimeMS?: number }
): Promise<QueryMatch[]> {
  return waehleIndex(ort, {
    mongodb: () => queryVectorsMongo(mongoSammlung(ort), queryVector, topK, inMongoFilter(filter), dimension, library, opts),
    postgres: async (ix) => {
      validateDimension(dimension)
      validateLibrary(library)
      return (await vektorSucheSql(ix, queryVector, topK, filter, dimension)).map(alsTreffer)
    },
  })
}

async function queryVectorsMongo(
  libraryKey: string,
  queryVector: number[],
  topK: number,
  filter: Record<string, unknown>,
  dimension: number,
  library: Library,
  opts?: { maxTimeMS?: number }
): Promise<QueryMatch[]> {
  validateDimension(dimension)
  validateLibrary(library)
  
  const col = await getVectorCollection(libraryKey, dimension, library)
  
  // Filter für kind: Standard nur Chunks/Chapter Summaries, kann überschrieben werden
  // Entferne kind aus filter, damit es nicht doppelt gesetzt wird
  const { kind, ...restFilter } = filter
  const kindFilter = kind || { $in: ['chunk', 'chapterSummary'] }
  
  // Vector Search Filter: Operator-Objekte ($eq, $ne, $gt, $gte, $lt, $lte, $in, $nin)
  // unveraendert, Arrays zu $in, direkte Werte zu $eq — reine Funktion mit Test
  // (vector-search-filter.ts; Befund 05.11.2026: $nin landete in $eq).
  const uebersetzt = vectorSearchFilterAus(restFilter, requiresTokenIndex)
  const vectorSearchFilter: Record<string, unknown> = {
    kind: kindFilter,
    ...uebersetzt.filter,
  }
  const arrayFieldsInFilter = uebersetzt.arrayFieldsInFilter
  
  // Warnung ausgeben, wenn Array-Felder verwendet werden (für Debugging)
  if (arrayFieldsInFilter.length > 0) {
    console.warn(`[vector-repo] ⚠️ Array-Felder in Filter verwendet, die Token-Indexe benötigen: ${arrayFieldsInFilter.join(', ')}. Stelle sicher, dass der Vector Search Index diese Felder als Token-Indexe definiert hat.`)
  }
  
  // Debug-Logging für Filter entfernt (Performance-Optimierung)
  // Filter wird nur noch bei Fehlern geloggt
  
  // Index-Status-Check entfernt: Wird bereits in config.chat geprüft, daher nicht zur Laufzeit nötig
  
  // Vector Search Aggregation Pipeline
  const pipeline: Document[] = [
    {
      $vectorSearch: {
        index: VECTOR_SEARCH_INDEX_NAME,
        path: 'embedding',
        queryVector: queryVector,
        numCandidates: topK > 100 
          ? Math.min(topK * 10, 1000) // Optimiert: 10x Multiplikator, max 1000 Kandidaten
          : Math.max(topK * 10, 100), // Konsistent 10x für alle Top-K Werte
        limit: topK,
        filter: vectorSearchFilter,
      },
    },
      // Score anhängen und nur das Embedding ausblenden. Bis 07.10.2026 stand
      // hier eine feste Einschlussliste (year, authors, …, tags, shortTitle):
      // dynamische Facetten der Library (z. B. lv_bewertung) kamen dadurch nie
      // beim Retriever an — Quellen-Header, Nachprüfung und Facetten-Metadaten
      // je Textstelle blieben leer, obwohl die Chunks die Werte trugen.
      { $addFields: { score: { $meta: 'vectorSearchScore' } } },
      { $project: { embedding: 0 } },
  ]

  let results: Document[]
  try {
    results = await col
      .aggregate(pipeline, opts?.maxTimeMS ? { maxTimeMS: opts.maxTimeMS } : undefined)
      .toArray()
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error)
    
    // Prüfe, ob es ein Token-Index-Fehler ist
    if (errorMsg.includes('needs to be indexed as token')) {
      const fieldMatch = errorMsg.match(/Path '([^']+)' needs to be indexed as token/)
      const fieldName = fieldMatch ? fieldMatch[1] : 'unbekanntes Feld'
      
      // Prüfe Index-Status für zusätzliche Informationen
      let indexStatusInfo = ''
      try {
        const indexDef = await getVectorSearchIndexDefinition(libraryKey, dimension, library)
        if (indexDef) {
          indexStatusInfo = `\n\nIndex-Status: ${indexDef.status || 'unbekannt'}`
          if (indexDef.status === 'INITIAL_SYNC') {
            indexStatusInfo += '\n⚠️ Der Index wird gerade indiziert. Bitte warten Sie einige Minuten, bis die Indizierung abgeschlossen ist.'
          }
        } else {
          indexStatusInfo = '\n\n⚠️ Index-Definition konnte nicht abgerufen werden.'
        }
      } catch {
        // Ignoriere Fehler beim Abrufen des Index-Status
      }
      
      const helpfulMessage = `MongoDB Vector Search Index-Fehler: Das Feld '${fieldName}' benötigt einen Token-Index für Array-Filter.

Collection: ${libraryKey}
Index-Name: ${VECTOR_SEARCH_INDEX_NAME}${indexStatusInfo}

Lösung:
1. Prüfen Sie in MongoDB Atlas, ob der Index '${VECTOR_SEARCH_INDEX_NAME}' auf der Collection '${libraryKey}' existiert
2. Prüfen Sie, ob der Index-Status 'ACTIVE' ist (nicht 'INITIAL_SYNC')
3. Wenn der Index existiert, aber '${fieldName}' fehlt:
   - Löschen Sie den Index '${VECTOR_SEARCH_INDEX_NAME}' in MongoDB Atlas
   - Der Index wird beim nächsten Aufruf automatisch mit allen benötigten Token-Indexen neu erstellt
   ODER aktualisieren Sie den Index manuell und fügen Sie '${fieldName}' als Token-Index hinzu

Siehe: docs/mongodb-vector-search-index.md für Details.`
      
      console.error(`[vector-repo] ${helpfulMessage}`)
      FileLogger.error('vector-repo', 'Token-Index fehlt', {
        libraryKey,
        fieldName,
        error: errorMsg,
        indexStatus: indexStatusInfo,
      })
      
      throw new Error(helpfulMessage)
    }
    
    // Andere Fehler weiterwerfen
    throw error
  }

  return results.map(alsTreffer)
}

/** Treffer der Vektorsuche (beide Umsetzungen): Score, Basis- und dynamische Felder. */
function alsTreffer(doc: Document): QueryMatch {
    const score = typeof doc.score === 'number' ? doc.score : 0
    const kind = doc.kind ? String(doc.kind) : 'chunk'
    
    // Basis-Metadaten
    const metadata: Record<string, unknown> = {
      libraryId: String(doc.libraryId || ''),
      user: String(doc.user || ''),
      fileId: String(doc.fileId || ''),
      fileName: doc.fileName ? String(doc.fileName) : undefined,
      kind,
      upsertedAt: doc.upsertedAt ? String(doc.upsertedAt) : undefined,
      // Facetten-Metadaten
      year: typeof doc.year === 'number' ? doc.year : undefined,
      authors: Array.isArray(doc.authors) ? doc.authors.map(String) : undefined,
      region: doc.region ? String(doc.region) : undefined,
      docType: doc.docType ? String(doc.docType) : undefined,
      source: doc.source ? String(doc.source) : undefined,
      tags: Array.isArray(doc.tags) ? doc.tags.map(String) : undefined,
      topics: Array.isArray(doc.topics) ? doc.topics.map(String) : undefined,
      track: doc.track ? String(doc.track) : undefined,
      speakers: Array.isArray(doc.speakers) ? doc.speakers.map(String) : undefined,
      date: doc.date ? String(doc.date) : undefined,
      shortTitle: doc.shortTitle ? String(doc.shortTitle) : undefined,
    }
    
    // Chunk-spezifische Felder (nur für chunks/chapterSummary)
    if (kind === 'chunk' || kind === 'chapterSummary') {
      metadata.chunkIndex = typeof doc.chunkIndex === 'number' ? doc.chunkIndex : undefined
      metadata.text = doc.text ? String(doc.text) : undefined
      metadata.headingContext = doc.headingContext ? String(doc.headingContext) : undefined
      metadata.startChar = typeof doc.startChar === 'number' ? doc.startChar : undefined
      metadata.endChar = typeof doc.endChar === 'number' ? doc.endChar : undefined
      // D7: Seite der Textstelle (nur Quellen mit Seitenankern)
      metadata.page = typeof doc.page === 'number' ? doc.page : undefined
      // Herkunft des Chunks fuer die Quellenangabe (chunks.ts liest sie aus meta)
      metadata.sourceType = typeof doc.sourceType === 'string' ? doc.sourceType : undefined
      metadata.slidePageNum = typeof doc.slidePageNum === 'number' ? doc.slidePageNum : undefined
      metadata.slideTitle = typeof doc.slideTitle === 'string' ? doc.slideTitle : undefined
      metadata.chapterTitle = typeof doc.chapterTitle === 'string' ? doc.chapterTitle : undefined
      metadata.chapterOrder = typeof doc.chapterOrder === 'number' ? doc.chapterOrder : undefined
      metadata.chapterId = typeof doc.chapterId === 'string' ? doc.chapterId : undefined
      metadata.anhangIndex = typeof doc.anhangIndex === 'number' ? doc.anhangIndex : undefined
      metadata.anhangTitle = typeof doc.anhangTitle === 'string' ? doc.anhangTitle : undefined
      metadata.anhangQuelle = typeof doc.anhangQuelle === 'string' ? doc.anhangQuelle : undefined
    }
    
    // Meta-Dokument-spezifische Felder
    if (kind === 'meta') {
      metadata.title = doc.title ? String(doc.title) : undefined
      metadata.summary = doc.summary ? String(doc.summary) : undefined
      metadata.teaser = doc.teaser ? String(doc.teaser) : undefined
      metadata.chunkCount = typeof doc.chunkCount === 'number' ? doc.chunkCount : undefined
      metadata.chaptersCount = typeof doc.chaptersCount === 'number' ? doc.chaptersCount : undefined
    }
    
    // Entferne undefined-Werte
    Object.keys(metadata).forEach(key => {
      if (metadata[key] === undefined) {
        delete metadata[key]
      }
    })

    // Dynamische Facetten der Library (z. B. lv_bewertung, arbeitsgruppe):
    // alle übrigen Top-Level-Felder des Chunks durchreichen, die oben nicht
    // abgebildet sind. Bis 07.10.2026 blieben sie hier hängen — der Retriever
    // sah nur die festen Basisfelder (Quellen-Header, Nachprüfung ohne Status).
    for (const [key, value] of Object.entries(doc)) {
      if (key === '_id' || key === 'score' || key === 'embedding' || key in metadata) continue
      if (value === undefined || value === null) continue
      metadata[key] = value
    }

    return {
      id: String(doc._id),
      score,
      metadata,
    }
}

/**
 * Query Documents (Meta-Dokumente) mit Vector Search für globale Dokumentensuche.
 * 
 * @param ort Index-Ort der Library (Welle P6)
 * @param queryVector - Query-Vektor für Suche
 * @param topK - Anzahl der Ergebnisse
 * @param filter - Filter-Beschreibung (`index-filter.ts`)
 * @param dimension - Embedding-Dimension (optional)
 * @returns Array von Query-Matches (nur Meta-Dokumente)
 */
export async function queryDocuments(
  ort: IndexOrt,
  queryVector: number[],
  topK: number,
  filter: IndexFilter = [],
  dimension: number,
  library: Library,
  /** Optionales Zeitlimit fuer die Aggregation — siehe `queryVectors`. */
  opts?: { maxTimeMS?: number }
): Promise<QueryMatch[]> {
  validateDimension(dimension)
  validateLibrary(library)

  return queryVectors(
    ort,
    queryVector,
    topK,
    // Nur Meta-Dokumente; eine `kind`-Bedingung des Aufrufers wird ersetzt (wie `{ ...filter, kind: 'meta' }`).
    [...filter.filter((b) => !('feld' in b && b.feld === 'kind')), f.gleich('kind', 'meta')],
    dimension,
    library,
    opts
  )
}

/**
 * Konvertiert shortTitle-Filter zu File-IDs.
 * Sucht Dokumente mit dem angegebenen shortTitle und gibt deren fileIds zurück.
 * 
 * @param ort Index-Ort der Library (Welle P6)
 * @param shortTitle shortTitle-Wert oder Array von Werten
 * @returns Array von File-IDs
 */
export async function convertShortTitleToFileIds(
  ort: IndexOrt,
  shortTitle: string | string[]
): Promise<string[]> {
  const shortTitleArray = Array.isArray(shortTitle) ? shortTitle : [shortTitle]
  
  if (shortTitleArray.length === 0) {
    return []
  }
  
  // Der Filter vergleicht `shortTitle` mit der ganzen Liste (nicht „einer der
  // Werte“) — so seit jeher; die SQL-Fassung tut dasselbe (Befund §11.10).
  return waehleIndex(ort, {
    mongodb: async () => {
      const docs = await findDocsMongo(
        mongoSammlung(ort),
        ort.libraryId,
        { shortTitle: shortTitleArray },
        {
          limit: 1000,
          sort: { upsertedAt: -1 },
        }
      )
      return docs.items
        .map(d => d.fileId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
    },
    postgres: (ix) => kurztitelListeSql(ix, shortTitleArray, 1000),
  })
}

/**
 * Löscht alle Vektoren für eine bestimmte FileID.
 * @param ort Index-Ort der Library (Welle P6)
 * @param fileId File-ID
 */
export async function deleteVectorsByFileId(
  ort: IndexOrt,
  fileId: string
): Promise<void> {
  // Reine Delete-Operation - kein Index-Setup benötigt
  await indexSchreiben(ort, indexWebSchreiben.deleteVectorsByFileId(fileId), () => waehleIndex(ort, {
    mongodb: async (col) => {
      await col.deleteMany({
        fileId,
      })
    },
    postgres: async (ix) => {
      await ix.loesche([f.gleich('fileId', fileId)])
    },
  }))
}

/**
 * Baut die MongoDB-Projection fuer die Galerie-Ansicht.
 *
 * Gibt nur die Felder zurueck, die fuer Karten/Tabellen-Rendering benoetigt werden.
 * Wenn `locale` gesetzt ist, wird zusaetzlich `docMetaJson.translations.gallery.<locale>`
 * (und optional `<fallbackLocale>`) projiziert. So bleiben grosse Felder wie
 * `markdown`/`summary` und Translations anderer Sprachen aus dem Payload.
 *
 * Hintergrund: Plan, Performance-Sanity-Check – verhindert Mega-Payloads bei 100+ Items.
 */
function buildGalleryProjection(
  locale?: string,
  fallbackLocale?: string,
): Record<string, 0 | 1> {
  const projection: Record<string, 0 | 1> = {
    _id: 0,
    fileId: 1,
    fileName: 1,
    title: 1,
    shortTitle: 1,
    year: 1,
    authors: 1,
    speakers: 1,
    speakers_image_url: 1,
    track: 1,
    date: 1,
    region: 1,
    docType: 1,
    source: 1,
    tags: 1,
    topics: 1,
    organisation: 1,
    slug: 1,
    coverImageUrl: 1,
    coverThumbnailUrl: 1,
    upsertedAt: 1,
    'docMetaJson.title': 1,
    'docMetaJson.shortTitle': 1,
    'docMetaJson.speakers': 1,
    'docMetaJson.track': 1,
    'docMetaJson.date': 1,
    'docMetaJson.speakers_image_url': 1,
    'docMetaJson.slug': 1,
    'docMetaJson.coverImageUrl': 1,
    'docMetaJson.coverThumbnailUrl': 1,
    'docMetaJson.pages': 1,
    'docMetaJson.detailViewType': 1,
    'docMetaJson.docType': 1,
    'docMetaJson.category': 1,
    'docMetaJson.handlungsfeld': 1,
    'docMetaJson.massnahme_nr': 1,
    'docMetaJson.lv_bewertung': 1,
    'docMetaJson.arbeitsgruppe': 1,
    'docMetaJson.vorschlag_quelle': 1,
    // Klimamaßnahmen-Bewertung (LLM-Schätzung + Begründungen)
    'docMetaJson.co2_einsparung_kt': 1,
    'docMetaJson.co2_einsparung_kt_begruendung': 1,
    'docMetaJson.durchsetzbarkeit': 1,
    'docMetaJson.durchsetzbarkeit_begruendung': 1,
    'docMetaJson.kosten_eur': 1,
    'docMetaJson.kosten_eur_begruendung': 1,
    'docMetaJson.score_wirkung': 1,
    'docMetaJson.score_soziales': 1,
    'docMetaJson.score_struktur': 1,
    'docMetaJson.score_bewusstsein': 1,
    'docMetaJson.perspektiven_begruendung': 1,
    'docMetaJson.dominant_perspektive': 1,
    'docMetaJson.bewertung_modell': 1,
    'docMetaJson.bewertung_stand': 1,
    'docMetaJson.prioritaets_index': 1,
    // website (E6): Menue-Reihenfolge fuer das dynamische Landingpage-Menue.
    'docMetaJson.menu_order': 1,
    // website (Phase C1): Menue-Bereich (main|footer|hidden) + Seiten-Rolle
    // (page|footer-content) fuer dokumentgetriebene Navigation + Website-Footer.
    'docMetaJson.menu_area': 1,
    'docMetaJson.site_role': 1,
    'docMetaJson.organisation': 1,
    'docMetaJson.topics': 1,
    'docMetaJson.tags': 1,
    'docMetaJson.sourcePath': 1,
    // RefurbedDevice-spezifische Felder fuer Gallery-Teaser (vollflaechige Karte)
    'docMetaJson.modell': 1,
    'docMetaJson.geraetetyp': 1,
    'docMetaJson.prozessor': 1,
    'docMetaJson.arbeitsspeicher': 1,
    'docMetaJson.festplatte': 1,
    'docMetaJson.grafik': 1,
    'docMetaJson.gewicht': 1,
    'docMetaJson.betriebssystem': 1,
    'docMetaJson.sourceFileName': 1,
    // Quellsprache des Originals (fuer getLocalized-Fallback auf Original)
    'docMetaJson.language': 1,
    // Publikations-Status (Tabellen-/Galerie-Badge)
    'docMetaJson.publication': 1,
    // Status pro Sprache (fuer Sprach-Chips in der Tabellenansicht)
    'docMetaJson.translationStatus': 1,
    // Diva-Texture-Pass-1-Felder (Stufe 3/4): in der Galerie als Badges
    // sichtbar und Basis fuer Gruppierung/Filter nach Stoffgruppe.
    'docMetaJson.group_name': 1,
    'docMetaJson.material_class': 1,
    'docMetaJson.material_type': 1,
    'docMetaJson.confidence_class': 1,
    'docMetaJson.confidence_type': 1,
    'docMetaJson.classification_locked': 1,
    'docMetaJson.classification_rejected': 1,
    'docMetaJson.needs_visual_refresh': 1,
    // Stufe 4c: persistierte Aehnlichkeits-Nachbarn (Top-K je Doc) + Stand.
    // Der Graph-Modus baut daraus die Similarity-Kanten OHNE Live-Vector-Suche
    // (Plan summen-und-synergie-aggregation, Todo similarity-persist).
    'docMetaJson.similarity_neighbors': 1,
    'docMetaJson.similarity_stand': 1,
  }

  // Locale-spezifische Galerie-Translations (klein, nur title/topicsLabels/etc.).
  // Wir laden bewusst NICHT translations.detail.* in der Galerie.
  if (locale) {
    projection[`docMetaJson.translations.gallery.${locale}`] = 1
  }
  if (fallbackLocale && fallbackLocale !== locale) {
    projection[`docMetaJson.translations.gallery.${fallbackLocale}`] = 1
  }

  return projection
}

/**
 * Sort-Optionen fuer Galerie-Queries.
 *
 * `'favoriteCount'` ist der virtuelle Sort-Schluessel fuer "nach Sternen"
 * - er wird im Repo durch eine $lookup-Aggregation aufgeloest. Die
 * Sekundaer-Schluessel (`year`, `upsertedAt`) sorgen fuer stabile
 * Pagination, wenn mehrere Dokumente die gleiche Sterne-Anzahl haben.
 */
export type GallerySort = Record<string, 1 | -1>

interface SharedFindDocsOptions {
  /**
   * Aktive UI-Locale fuer die Galerie. Wird genutzt, um in der Projection
   * `docMetaJson.translations.gallery.<locale>` (und ggf. `<fallbackLocale>`)
   * mitzuladen. So bleibt der Payload klein und es wird kein N+1 ausgeloest.
   */
  locale?: string
  /** Fallback-Locale fuer den UI-Lookup (siehe `library.config.translations.fallbackLocale`) */
  fallbackLocale?: string
  /**
   * E-Mail des aktuellen Users (case-insensitiv erwartet, das Repo
   * normalisiert noch einmal). Wird fuer das `isFavorite`-Feld pro Doc
   * gebraucht; bei anonymen Aufrufen leerer String oder undefined.
   */
  userEmail?: string
  /**
   * ADR 0012: `publicPublishing.starCountsPublic` der Library. Ohne
   * `userEmail` (kein Mitglied) haengt der Lookup dann nur `favoriteCount`
   * an — keine Voter-Namen, kein `isFavorite`.
   */
  starCountsPublic?: boolean
}

/**
 * Prueft, ob ein Sort-Objekt nach `favoriteCount` sortiert. Ist das der
 * Fall, muss der `$lookup`-Stage VOR `$sort/$skip/$limit` laufen, damit
 * die Sortierung global ueber alle Pages stabil bleibt.
 */
function sortNeedsFavoriteLookup(sort: GallerySort | undefined): boolean {
  if (!sort) return false
  return Object.prototype.hasOwnProperty.call(sort, 'favoriteCount')
}

/**
 * Findet Meta-Dokumente (für Gallery-Anzeige).
 *
 * Liefert Sterne-Aggregation (`favoriteCount`, `favoriteVoters`,
 * `isFavorite`) gleich mit, indem ein `$lookup` auf
 * `source_user_states` an die Pipeline angehaengt wird. Damit muss das
 * Frontend keinen separaten Aggregations-Endpoint mehr aufrufen.
 *
 * @param ort Index-Ort der Library (Welle P6)
 * @param filter Filter-Beschreibung (`index-filter.ts`)
 * @param options Query-Optionen (inkl. optional `userEmail` fuer `isFavorite`)
 * @returns Items mit Sterne-Daten + Gesamtcount
 */
async function findDocsLokal(
  ort: IndexOrt,
  filter: IndexFilter,
  options: FindDocsOptions = {}
): Promise<{ items: DocCardMeta[]; total: number }> {
  return waehleIndex(ort, {
    mongodb: () => findDocsMongo(mongoSammlung(ort), ort.libraryId, inMongoFilter(filter), options),
    postgres: async (ix) => {
      const [rows, total] = await Promise.all([
        galerieZeilenSql(ix, {
          filter,
          projektion: buildGalleryProjection(options.locale, options.fallbackLocale),
          sort: options.sort,
          columnSort: options.columnSort,
          skip: options.skip,
          limit: options.limit,
          sterne: { userEmail: options.userEmail, starCountsPublic: options.starCountsPublic },
        }),
        ix.zaehle([f.gleich('kind', 'meta'), ...filter]),
      ])
      return { items: rows.map((r) => alsKarte(r, options)), total }
    },
  })
}

type FindDocsOptions = SharedFindDocsOptions & {
  limit?: number
  skip?: number
  sort?: GallerySort
  /**
   * Globale Spalten-Sortierung (Tabellenansicht): validierte Spec aus dem
   * API-Layer. Hat Vorrang vor `sort`; leere Werte sortieren ans Ende
   * (siehe lib/documents/column-sort.ts).
   */
  columnSort?: GalleryColumnSortSpec
}

/** Zeile der Galerie-Abfrage → Karte (beide Umsetzungen, mit Locale-Overlay). */
function alsKarte(r: Document, options: SharedFindDocsOptions): DocCardMeta {
  if (typeof r === 'object' && r !== null && 'fileId' in r && typeof r.fileId === 'string') {
    return convertMongoDocToDocCardMeta(r as unknown as MongoDocForConversion, {
      locale: options.locale,
      fallbackLocale: options.fallbackLocale,
    })
  }
  throw new Error('Document missing fileId field')
}

async function findDocsMongo(
  libraryKey: string,
  libraryId: string,
  filter: Record<string, unknown>,
  options: FindDocsOptions = {}
): Promise<{ items: DocCardMeta[]; total: number }> {
  // PERFORMANCE: Nutze direkt getCollection statt getVectorCollection, um Overhead (Dimension-Check, Index-Check) zu vermeiden
  const col = await getCollection<Document>(libraryKey)
  
  // PERFORMANCE: Erstelle Indexe für Gallery-Queries (nur einmal pro Collection)
  if (!ensuredIndexesForCollections.has(libraryKey)) {
    try {
      await Promise.all([
        // Index für kind + libraryId (häufigste Filter-Kombination)
        col.createIndex({ kind: 1, libraryId: 1 }, { name: 'kind_libraryId', background: true }),
        // Index für Sortierung nach year und upsertedAt
        col.createIndex({ year: -1, upsertedAt: -1 }, { name: 'year_upsertedAt_desc', background: true }),
        // Index für upsertedAt allein (für Sortierung ohne year)
        col.createIndex({ upsertedAt: -1 }, { name: 'upsertedAt_desc', background: true }),
      ])
      ensuredIndexesForCollections.add(libraryKey)
    } catch {
      // Indexe könnten bereits existieren, das ist OK
      ensuredIndexesForCollections.add(libraryKey)
    }
  }
  
  const query = {
    kind: 'meta',
    libraryId,
    ...filter,
  }

  const projection = buildGalleryProjection(options.locale, options.fallbackLocale)
  // `$lookup` reichert favoriteCount/favoriteVoters/isFavorite an; die
  // Felder muessen explizit projiziert werden, sonst entfernt $project sie.
  const projectionWithFavorites: Record<string, 0 | 1> = {
    ...projection,
    favoriteCount: 1,
    favoriteVoters: 1,
    isFavorite: 1,
    commentCount: 1,
  }

  const lookupStages = [
    ...waehleSterneStages({ libraryId, userEmail: options.userEmail, starCountsPublic: options.starCountsPublic }),
    ...buildCommentLookupStages(libraryId, options.userEmail),
  ]
  const columnSort = options.columnSort
  const lookupBeforeSort =
    sortNeedsFavoriteLookup(options.sort) || columnSort?.source === 'favorites'

  // Prioritäts-Indikator ist ein PERSISTIERTES Feld (docMetaJson.prioritaets_index);
  // `sort=rating` sortiert direkt danach – keine $addFields-Laufzeitberechnung nötig.
  // columnSort (Tabellen-Spaltenkopf) hat Vorrang vor `sort` und sortiert
  // global VOR $skip/$limit — leere Werte ans Ende (buildColumnSortStages).
  // PERFORMANCE: Embedding (43KB/Doc) SOFORT ausschliessen — die Galerie
  // braucht es nie, aber $sort haelt sonst die vollen Dokumente im Heap.
  // Gemessen 2026-07-09 (606 Docs, Atlas): limit=200 4,7s -> 1,6s.
  const pipeline: Document[] = [{ $match: query }, { $project: { embedding: 0 } }]
  if (lookupBeforeSort) pipeline.push(...lookupStages)
  if (columnSort) pipeline.push(...(buildColumnSortStages(columnSort) as Document[]))
  else if (options.sort) pipeline.push({ $sort: options.sort })
  if (typeof options.skip === 'number' && options.skip > 0) pipeline.push({ $skip: options.skip })
  if (typeof options.limit === 'number' && options.limit > 0) pipeline.push({ $limit: options.limit })
  if (!lookupBeforeSort) pipeline.push(...lookupStages)
  pipeline.push({ $project: projectionWithFavorites })

  const [rows, totalCount] = await Promise.all([
    col.aggregate(pipeline).toArray(),
    col.countDocuments(query),
  ])

  return {
    items: rows.map((r) => alsKarte(r, options)),
    total: totalCount
  }
}

/** Labels für Dokumente ohne Gruppenzuordnung (müssen mit use-gallery-data übereinstimmen) */
const NO_GROUP_YEAR = 'Ohne Jahrgang'
const NO_GROUP_OTHER = 'Ohne Zuordnung'

/**
 * Findet Meta-Dokumente gruppenweise (für Galerie mit fließendem Scroll).
 * Pagination erfolgt nach Gruppen: jede "Seite" liefert die nächsten N Gruppen inkl. aller Docs,
 * sodass neue Inhalte unten angehängt werden und kein sprunghaftes Scrollen entsteht.
 *
 * @param ort Index-Ort der Library (Welle P6)
 * @param filter MongoDB-Basis-Filter (wie bei findDocs)
 * @param options groupBy (z.B. 'year' oder 'category'), groupOffset, groupsLimit
 * @returns Gruppen mit Items und totalGroups
 */
async function findDocsGroupedLokal(
  ort: IndexOrt,
  filter: IndexFilter,
  options: GroupedOptions
): Promise<GroupedResult> {
  return waehleIndex(ort, {
    mongodb: () => findDocsGroupedMongo(mongoSammlung(ort), ort.libraryId, inMongoFilter(filter), options),
    postgres: async (ix) => {
      const ohneGruppe = options.groupBy === 'year' ? NO_GROUP_YEAR : NO_GROUP_OTHER
      const seite = await gruppenSchluesselSql(ix, filter, { ...options, ohneGruppe })
      const groups: GroupedResult['groups'] = []
      for (const key of seite.keys) {
        const rows = await galerieZeilenSql(ix, {
          filter: [...filter, ...gruppenFilter(options.groupBy, key, ohneGruppe)],
          projektion: buildGalleryProjection(options.locale, options.fallbackLocale),
          sort: options.sortWithinGroup ?? { year: -1, upsertedAt: -1 },
          sterne: { userEmail: options.userEmail, starCountsPublic: options.starCountsPublic },
        })
        groups.push({ key, items: rows.map((r) => alsKarte(r, options)) })
      }
      return { groups, totalGroups: seite.totalGroups, totalDocs: seite.totalDocs }
    },
  })
}

type GroupedOptions = SharedFindDocsOptions & {
  groupBy: string
  groupOffset: number
  groupsLimit: number
  sortWithinGroup?: GallerySort
}

interface GroupedResult {
  groups: Array<{ key: string | number; items: DocCardMeta[] }>
  totalGroups: number
  /** Gesamtzahl aller Dokumente (unabhängig von Gruppierung/Pagination) */
  totalDocs: number
}

async function findDocsGroupedMongo(
  libraryKey: string,
  libraryId: string,
  filter: Record<string, unknown>,
  options: GroupedOptions
): Promise<GroupedResult> {
  const col = await getCollection<Document>(libraryKey)
  const baseQuery = { kind: 'meta' as const, libraryId, ...filter }
  const groupBy = options.groupBy
  const sortWithinGroup = options.sortWithinGroup ?? { year: -1, upsertedAt: -1 }

  // Gruppenschlüssel: Jahr top-level; category mit handlungsfeld-Fallback; sonst metaKey in docMetaJson/top-level
  const isYear = groupBy === 'year'
  const groupKeyExpr: Document =
    isYear
      ? { $ifNull: ['$year', '$docMetaJson.year'] }
      : groupBy === 'category'
        ? { $ifNull: ['$docMetaJson.category', '$docMetaJson.handlungsfeld'] }
        : { $ifNull: [`$${groupBy}`, `$docMetaJson.${groupBy}`] }

  // Normierung: fehlende, null und leere Werte als "Ohne Zuordnung" / "Ohne Jahrgang".
  // Das aeussere $ifNull macht aus einem FEHLENDEN Feld '' — `$eq: [fehlend, null]`
  // ist in MongoDB false. Ohne das entstand eine eigene Gruppe `null` („Jahr null"),
  // sobald ein Dokument weder `year` noch `docMetaJson.year` hatte (Befund 09.12.2026).
  const noGroupLabel = isYear ? NO_GROUP_YEAR : NO_GROUP_OTHER
  const keyOrEmpty: Document = { $ifNull: [groupKeyExpr, ''] }
  const normalizedGroupKey: Document = {
    $cond: { if: { $eq: [keyOrEmpty, ''] }, then: noGroupLabel, else: keyOrEmpty },
  }

  // Aggregation: distinct group keys, sortiert, dann skip/limit für "Seite"
  const sortOrder = isYear ? -1 : 1
  const pipeline: Document[] = [
    { $match: baseQuery },
    { $addFields: { __groupKey: normalizedGroupKey } },
    { $group: { _id: '$__groupKey' } },
    { $sort: { _id: sortOrder } },
    // "Ohne Zuordnung" / "Ohne Jahrgang" ans Ende
    { $addFields: { __sortEnd: { $cond: [{ $eq: ['$_id', noGroupLabel] }, 1, 0] } } },
    { $sort: { __sortEnd: 1, _id: sortOrder } },
    { $skip: options.groupOffset },
    { $limit: options.groupsLimit },
  ]

  // Parallele Abfragen für Performance: Gruppenschlüssel, Gruppenanzahl und Gesamtdokumente
  const [groupKeysResult, totalGroupsAgg, totalDocsCount] = await Promise.all([
    col.aggregate(pipeline).toArray(),
    col.aggregate([
      { $match: baseQuery },
      { $addFields: { __groupKey: normalizedGroupKey } },
      { $group: { _id: '$__groupKey' } },
      { $count: 'total' },
    ]).toArray(),
    col.countDocuments(baseQuery),
  ])
  const totalGroups = (totalGroupsAgg[0] as { total?: number } | undefined)?.total ?? 0

  const keys = groupKeysResult.map((r: Document) => r._id as string | number)

  // Zentrale Galerie-Projection (inkl. locale-spezifischer Translations) +
  // Sterne-Felder, die der `$lookup` anhaengt.
  const projection = buildGalleryProjection(options.locale, options.fallbackLocale)
  const projectionWithFavorites: Record<string, 0 | 1> = {
    ...projection,
    favoriteCount: 1,
    favoriteVoters: 1,
    isFavorite: 1,
    commentCount: 1,
  }

  const lookupStages = [
    ...waehleSterneStages({ libraryId, userEmail: options.userEmail, starCountsPublic: options.starCountsPublic }),
    ...buildCommentLookupStages(libraryId, options.userEmail),
  ]
  const lookupBeforeSort = sortNeedsFavoriteLookup(sortWithinGroup)

  const groups: Array<{ key: string | number; items: DocCardMeta[] }> = []

  for (const key of keys) {
    // Mitglieder einer Gruppe ueber DENSELBEN Ausdruck wie der Schluessel: Jedes
    // Dokument liegt in genau einer Gruppe. Vorher beschrieb ein eigener Filter
    // die Mitglieder, und der wich vom Schluessel ab — `{ year: null }` traf auch
    // Dokumente der Gruppe „Ohne Jahrgang", die dadurch doppelt erschienen.
    const groupFilter = { $expr: { $eq: [normalizedGroupKey, key] } }

    // Aggregation pro Gruppe: $match -> [$lookup falls fuer Sort noetig]
    // -> $sort -> $lookup -> $project. Dadurch erhaelt jede Karte
    // direkt die Sterne-Daten und braucht keinen Folge-Round-Trip.
    // WICHTIG: baseQuery UND groupFilter per $and kombinieren, nicht spreaden.
    // Beide können einen `$or` enthalten (baseQuery = Freitext-Suche,
    // groupFilter = Gruppenschlüssel). Beim Spread `{ ...baseQuery, ...groupFilter }`
    // würde groupFilter.$or den Such-`$or` ÜBERSCHREIBEN -> der Suchfilter ginge
    // in der Gruppen-Mitgliederliste verloren (Count gefiltert, Liste zeigt alle).
    const groupPipeline: Document[] = [
      { $match: { $and: [baseQuery, groupFilter] } },
      // PERFORMANCE: Embedding vor Sort/Lookup ausschliessen (siehe findDocs).
      { $project: { embedding: 0 } },
    ]
    if (lookupBeforeSort) groupPipeline.push(...lookupStages)
    if (sortWithinGroup) groupPipeline.push({ $sort: sortWithinGroup })
    if (!lookupBeforeSort) groupPipeline.push(...lookupStages)
    groupPipeline.push({ $project: projectionWithFavorites })

    const rows = await col.aggregate(groupPipeline).toArray()
    // Locale-Overlay: siehe findDocs (gleiches Vorgehen fuer gruppierte Galerie).
    groups.push({ key, items: rows.map((r) => alsKarte(r, options)) })
  }

  return { groups, totalGroups, totalDocs: totalDocsCount }
}

/**
 * Aggregiert Facetten-Werte aus Meta-Dokumenten.
 * @param ort Index-Ort der Library (Welle P6)
 * @param filter Filter-Beschreibung (`index-filter.ts`)
 * @param defs Facetten-Definitionen
 * @returns Aggregierte Facetten-Werte
 */
async function aggregateFacetsLokal(
  ort: IndexOrt,
  filter: IndexFilter,
  defs: Array<{ metaKey: string; type: string; label?: string }>,
  /** Auswahl je Feld (siehe `aggregateFacetsMongo`); Mongo-Form `{ feld: { $in } }`. */
  facetSelections: IndexAuswahl = {}
): Promise<Record<string, Array<{ value: string; count: number }>>> {
  return waehleIndex(ort, {
    mongodb: () => aggregateFacetsMongo(mongoSammlung(ort), ort.libraryId, inMongoFilter(filter), defs, auswahlInMongo(facetSelections)),
    postgres: (ix) => facettenSql(ix, filter, defs, facetSelections),
  })
}

async function aggregateFacetsMongo(
  libraryKey: string,
  libraryId: string,
  filter: Record<string, unknown>,
  defs: Array<{ metaKey: string; type: string; label?: string }>,
  /**
   * Aktive Facetten-AUSWAHL je metaKey (disjunctive faceting): beim Zaehlen
   * einer Facette werden alle Auswahlen AUSSER der eigenen angewendet. Sonst
   * filtert sich eine Single-Wert-Facette nach dem ersten Klick selbst leer
   * und Multi-Select ist im UI unmoeglich (Befund 2026-07-13). `filter`
   * enthaelt dann nur noch die facetten-unabhaengigen Bedingungen
   * (Typ-Filter, Publikation, Suche).
   */
  facetSelections: Record<string, unknown> = {}
): Promise<Record<string, Array<{ value: string; count: number }>>> {
  // PERFORMANCE: Nutze direkt getCollection statt getVectorCollection, um Overhead (Dimension-Check, Index-Check) zu vermeiden
  const col = await getCollection<Document>(libraryKey)

  const match: Record<string, unknown> = {
    kind: 'meta', // Nur Meta-Dokumente!
    libraryId,
    ...filter,
  }

  // Ohne Definitionen gibt es nichts zu zaehlen — Mongo lehnt ein leeres `$facet`
  // mit Fehler 500 ab (Befund 27.09.: Library ohne sichtbare Facetten).
  if (defs.filter((d) => d.metaKey).length === 0) return {}
  const selectionKeys = Object.keys(facetSelections)
  const facetStages: Record<string, Document[]> = {}

  for (const d of defs) {
    const key = d.metaKey
    if (!key) continue

    const arr: Document[] = []

    // Disjunctive faceting: alle Facetten-Auswahlen AUSSER der eigenen —
    // so bleiben die weiteren Werte der eigenen Gruppe anklickbar (Multi).
    const others: Record<string, unknown> = {}
    for (const sk of selectionKeys) {
      if (sk !== key) others[sk] = facetSelections[sk]
    }
    if (Object.keys(others).length > 0) arr.push({ $match: others })

    // Suche sowohl auf Top-Level als auch in docMetaJson
    // Verwende $ifNull um den ersten vorhandenen Wert zu nehmen
    const topLevelField = `$${key}`
    const docMetaField = `$docMetaJson.${key}`

    // Projektiere ein virtuelles Feld, das den Wert von Top-Level oder docMetaJson nimmt
    arr.push({
      $addFields: {
        [`__facet_${key}`]: { $ifNull: [topLevelField, docMetaField] }
      }
    })

    // Null/fehlende ausschließen (auf dem virtuellen Feld)
    arr.push({ $match: { [`__facet_${key}`]: { $exists: true, $ne: null } } })

    if (d.type === 'string[]') {
      arr.push({ $unwind: `$__facet_${key}` })
    }

    arr.push({ $group: { _id: `$__facet_${key}`, count: { $sum: 1 } } })
    arr.push({ $sort: { _id: 1 } })

    facetStages[key] = arr
  }

  const pipeline: Document[] = [
    { $match: match },
    // PERFORMANCE: Embedding (43KB/Doc) nicht durch die $facet-Stage schleppen
    // (gleiche RAM-Falle wie in findDocs, Befund 2026-07-09).
    { $project: { embedding: 0 } },
    { $facet: facetStages },
  ]
  
  const [res] = await col.aggregate(pipeline).toArray()
  
  const out: Record<string, Array<{ value: string; count: number }>> = {}
  
  for (const d of defs) {
    const rows = Array.isArray(res?.[d.metaKey]) 
      ? res[d.metaKey] as Array<{ _id: unknown; count: number }> 
      : []
    
    out[d.metaKey] = rows
      .map(r => ({ value: String(r._id), count: Number(r.count) || 0 }))
      .filter(x => x.value.length > 0)
  }
  
  return out
}

/**
 * Liefert die distinkten `detailViewType`-Werte der Meta-Dokumente einer
 * Library (Plan 1 · A4a — Typ-Leitfilter). Dokumente OHNE Typ tauchen NICHT
 * auf — sie gelten als Library-Default und werden vom Aufrufer ergaenzt.
 * Coalesct Top-Level und `docMetaJson.detailViewType` (wie aggregateFacets).
 */
async function distinctViewTypesLokal(ort: IndexOrt): Promise<string[]> {
  return waehleIndex(ort, {
    mongodb: () => distinctViewTypesMongo(mongoSammlung(ort), ort.libraryId),
    postgres: (ix) => ansichtsTypenSql(ix),
  })
}

async function distinctViewTypesMongo(
  libraryKey: string,
  libraryId: string,
): Promise<string[]> {
  const col = await getCollection<Document>(libraryKey)
  const rows = await col
    .aggregate([
      { $match: { kind: 'meta', libraryId } },
      { $addFields: { __dvt: { $ifNull: ['$detailViewType', '$docMetaJson.detailViewType'] } } },
      { $match: { __dvt: { $type: 'string', $ne: '' } } },
      { $group: { _id: '$__dvt' } },
      { $sort: { _id: 1 } },
    ])
    .toArray()
  return rows.map((r) => String((r as { _id: unknown })._id)).filter((v) => v.length > 0)
}

/**
 * Holt Meta-Dokument nach FileID.
 * @param ort Index-Ort der Library (Welle P6)
 * @param fileId File-ID
 * @returns Meta-Dokument oder null
 */
export async function getMetaByFileId(
  ort: IndexOrt,
  fileId: string
): Promise<VectorDocument | null> {
  // Reine Lese-Operation - kein Index-Setup benötigt.
  // H4b-4: fuer eine verbundene Library ueber `index.getByFileIds` (sonst verloere ein Ingest
  // auf dem Geraet Entwurfs-Status, Uebersetzungen und Cover des bestehenden Meta-Dokuments).
  return indexLesen(
    ort,
    async (w) => {
      const doc = (await indexWeb.getByFileIds([fileId])(w)).get(fileId)
      return doc ? ({ ...doc, _id: `${fileId}-meta`, kind: 'meta' } as VectorDocument) : null
    },
    async () => {
      const doc = await waehleIndex<Document | null>(ort, {
        mongodb: (col) => col.findOne({
          _id: `${fileId}-meta`,
          kind: 'meta',
        } as Partial<Document>),
        postgres: (ix) => ix.eins([f.gleich('_id', `${fileId}-meta`), f.gleich('kind', 'meta')]),
      })
      return doc as VectorDocument | null
    },
  )
}

/**
 * Schreibt eine Translation-Sub-Map (gallery+detail) fuer eine konkrete Locale
 * atomar in `docMetaJson.translations` und aktualisiert den Status.
 *
 * Verwendet dot-notation, damit andere Locales nicht ueberschrieben werden.
 * Wird vom Worker (`phase-translations`) nach erfolgreicher LLM-Antwort
 * aufgerufen.
 */
export async function setDocTranslationForLocale(
  ort: IndexOrt,
  fileId: string,
  locale: string,
  payload: {
    gallery?: Record<string, unknown>
    detail?: Record<string, unknown>
    status: 'done' | 'failed' | 'pending'
    error?: string
    /** Maschinelle Fassung der Textfelder vor den Hand-Korrekturen (`translationMachine.<locale>`). */
    machine?: Record<string, string>
    /** Fingerabdruck des Originals zum Zeitpunkt der Uebersetzung (`translationSource.<locale>`). */
    source?: Record<string, unknown>
  },
): Promise<boolean> {
  const set: Record<string, unknown> = {
    [`docMetaJson.translationStatus.${locale}`]: payload.status,
  }
  if (payload.machine) set[`docMetaJson.translationMachine.${locale}`] = payload.machine
  if (payload.source) set[`docMetaJson.translationSource.${locale}`] = payload.source
  if (payload.gallery && Object.keys(payload.gallery).length > 0) {
    set[`docMetaJson.translations.gallery.${locale}`] = payload.gallery
  }
  if (payload.detail && Object.keys(payload.detail).length > 0) {
    set[`docMetaJson.translations.detail.${locale}`] = payload.detail
  }
  if (payload.error) {
    set[`docMetaJson.translationErrors.${locale}`] = payload.error
  }
  return setzeMetaDokument(ort, fileId, set)
}

/**
 * Patchet die Publikations-Metadaten eines Dokuments (Doc-Translations Refactor).
 *
 * Setzt `docMetaJson.publication.{status,publishedAt,publishedBy}` am
 * Meta-Dokument, spiegelt den Status als `publicationStatus` an die Chunks
 * und Kapitel-Zusammenfassungen der Quelle und (optional) initialisiert `docMetaJson.translationStatus.<locale> = 'pending'`
 * fuer alle uebergebenen Ziel-Locales – damit die UI direkt nach dem
 * Publish-Klick die Status-Chips zeigen kann, bevor die Worker beginnen.
 *
 * Wird ausschliesslich von der Publish-API aufgerufen.
 */
export async function setDocPublication(
  ort: IndexOrt,
  fileId: string,
  patch: {
    status: 'draft' | 'published'
    publishedBy?: string
    targetLocales?: string[]
  },
): Promise<boolean> {
  const set: Record<string, unknown> = {
    'docMetaJson.publication.status': patch.status,
    'docMetaJson.publication.publishedAt': patch.status === 'published' ? new Date().toISOString() : null,
  }
  if (patch.publishedBy) set['docMetaJson.publication.publishedBy'] = patch.publishedBy
  if (patch.status === 'published' && Array.isArray(patch.targetLocales)) {
    for (const loc of patch.targetLocales) {
      // Initial-Status fuer jede Ziel-Locale: 'pending' (Worker setzt spaeter 'done'/'failed').
      set[`docMetaJson.translationStatus.${loc}`] = 'pending'
    }
  }
  if (!(await setzeMetaDokument(ort, fileId, set))) return false
  // Spiegel an den Chunks (Befund 06.11.2026): der Gast-Filter der Vektorsuche
  // prueft `publicationStatus` statt einer Liste aller Entwurfs-Ids.
  // E16/F3: Eine interne Datei bleibt fuer Gaeste verborgen, auch wenn sie publiziert wird.
  const meta = await getMetaByFileId(ort, fileId)
  await setChunkPublicationStatus(ort, fileId, publicationStatusAus({ ...(meta?.docMetaJson ?? {}), publication: { status: patch.status } }))
  return true
}

/**
 * Patcht die Pass-1-Klassifikation eines Materials in `docMetaJson` (Stufe 4).
 *
 * Nutzt dot-notation `$set`, damit andere docMetaJson-Felder unangetastet
 * bleiben (insbesondere `group_name`, `classification_locked`, `classification_rejected`,
 * `availability_*`). Wird vom Batch-Klassifikations-Runner pro Mitglied aufgerufen,
 * damit die Galerie die neuen Badges sofort zeigt — ohne komplettes Re-Ingest.
 */
export async function setDocPass1Classification(
  ort: IndexOrt,
  fileId: string,
  patch: {
    material_class: string
    material_type: string
    confidence_class: number
    confidence_type: number | ''
    needs_human_review: boolean
    last_pass: 1
    pass1_status: 'done' | 'needs_review'
    /**
     * Optional: setzt `docMetaJson.needs_visual_refresh` mit. `true`, wenn die
     * Klasse durch die Propagation gegenueber dem alten Wert wechselt
     * (Korrektur-Lauf in Stufe 5 erforderlich). `undefined` laesst den
     * vorhandenen Wert unangetastet.
     */
    needs_visual_refresh?: boolean
  },
): Promise<boolean> {
  const set: Record<string, unknown> = {
    'docMetaJson.material_class': patch.material_class,
    'docMetaJson.material_type': patch.material_type,
    'docMetaJson.confidence_class': patch.confidence_class,
    'docMetaJson.confidence_type': patch.confidence_type,
    'docMetaJson.needs_human_review': patch.needs_human_review,
    'docMetaJson.last_pass': patch.last_pass,
    'docMetaJson.pass1_status': patch.pass1_status,
  }
  if (patch.needs_visual_refresh === true) {
    set['docMetaJson.needs_visual_refresh'] = true
  }
  return setzeMetaDokument(ort, fileId, set)
}

/**
 * Holt Meta-Dokumente nach FileIDs (für Kompatibilität mit doc-meta-repo).
 * @param ort Index-Ort der Library (Welle P6)
 * @param fileIds Array von File-IDs
 * @returns Map von FileID zu VectorDocument
 */
async function getByFileIdsLokal(
  ort: IndexOrt,
  fileIds: string[]
): Promise<Map<string, VectorDocument>> {
  // Reine Lese-Operation - kein Index-Setup benötigt
  const rows = await waehleIndex<Document[]>(ort, {
    mongodb: (col) => col.find(
      {
        kind: 'meta',
        libraryId: ort.libraryId,
        fileId: { $in: fileIds },
      },
      { projection: { _id: 0 } }
    ).toArray(),
    postgres: (ix) => ix.finde([f.gleich('kind', 'meta'), f.einer('fileId', fileIds)], { projektion: { _id: 0 } }),
  })
  
  const map = new Map<string, VectorDocument>()
  for (const r of rows) {
    const doc = r as unknown as VectorDocument
    if (doc.fileId) {
      map.set(doc.fileId, doc)
    }
  }
  return map
}

/**
 * Findet Dokument-Summaries (für Summary-Retriever).
 * @param ort Index-Ort der Library (Welle P6)
 * @param filter Filter-Beschreibung (`index-filter.ts`)
 * @param options Query-Optionen
 * @param skipChapters Ob Chapters übersprungen werden sollen
 * @returns Array von Dokument-Summaries
 */
export async function findDocSummaries(
  ort: IndexOrt,
  filter: IndexFilter,
  options: {
    limit?: number
    skip?: number
    sort?: Record<string, 1 | -1>
  } = {},
  skipChapters: boolean = false
): Promise<Array<{
  fileId: string
  fileName?: string
  chaptersCount?: number
  chapters?: Array<{ title?: string; summary?: string; overview?: boolean }>
  docSummary?: string  // Für Rückwärtskompatibilität
  summary?: string      // Neues Feld
  teaser?: string       // Neues Feld
}>> {
  // Reine Lese-Operation - kein Index-Setup benötigt
  const projection: Record<string, 0 | 1> = {
    _id: 0,
    libraryId: 1,
    fileId: 1,
    fileName: 1,
    summary: 1,
    teaser: 1,
    'docMetaJson.summary': 1,
    'docMetaJson.teaser': 1,
  }
  
  if (!skipChapters) {
    projection.chaptersCount = 1
    projection.chapters = 1
  }
  
  const rows = await waehleIndex<Document[]>(ort, {
    mongodb: (col) => {
      const query: Record<string, unknown> = {
        kind: 'meta',
        libraryId: ort.libraryId,
        ...inMongoFilter(filter),
      }
      const cursor = col.find(query, { projection })
      if (options.sort) {
        cursor.sort(options.sort)
      }
      if (typeof options.skip === 'number') {
        cursor.skip(options.skip)
      }
      if (typeof options.limit === 'number') {
        cursor.limit(options.limit)
      }
      return cursor.toArray()
    },
    postgres: (ix) => ix.finde([f.gleich('kind', 'meta'), ...filter], {
      projektion: projection,
      sortierung: options.sort,
      ueberspringen: options.skip,
      anzahl: options.limit,
    }),
  })
  
  return rows.map(r => {
    const docMeta = r.docMetaJson && typeof r.docMetaJson === 'object'
      ? r.docMetaJson as Record<string, unknown>
      : undefined
    
    // Summary und Teaser aus Top-Level oder docMetaJson extrahieren
    const summary = r.summary || (docMeta?.summary as string | undefined)
    const teaser = r.teaser || (docMeta?.teaser as string | undefined)
    
    const rawChapters = r.chapters
    const chaptersArr = Array.isArray(rawChapters)
      ? (rawChapters as Array<unknown>).map(c => {
          const o = c && typeof c === 'object' ? c as Record<string, unknown> : {}
          return {
            title: typeof o.title === 'string' ? o.title : undefined,
            summary: typeof o.summary === 'string' ? o.summary : undefined,
          }
        })
      : undefined
    
    return {
      fileId: r.fileId,
      fileName: r.fileName,
      chaptersCount: typeof r.chaptersCount === 'number' ? r.chaptersCount : undefined,
      chapters: chaptersArr,
      docSummary: summary, // Für Rückwärtskompatibilität
      summary, // Neues Feld
      teaser, // Neues Feld
    }
  })
}

/**
 * Erstellt Facetten-Indizes für Meta-Dokumente.
 * @param ort Index-Ort der Library (Welle P6)
 * @param defs Facetten-Definitionen
 */
export async function ensureFacetIndexes(ort: IndexOrt, defs: FacetDef[]): Promise<void> {
  await waehleIndex(ort, {
    mongodb: () => ensureFacetIndexesMongo(mongoSammlung(ort), defs),
    // Unter postgres gibt es keine Indizes je Facette: Facetten lesen nur
    // Meta-Zeilen (Index `index_dokumente_art`), gemessen in Probe O0 (§11.10).
    postgres: async () => undefined,
  })
}

async function ensureFacetIndexesMongo(libraryKey: string, defs: FacetDef[]): Promise<void> {
  // Facetten-Indizes erstellen - kein Vector Search Index-Setup benötigt
  const col = await getCollectionOnly(libraryKey)
  const jobs: Array<Promise<string | void>> = []
  
  // Prüfe existierende Indizes einmal (für Performance)
  const existingIndexes = await col.listIndexes().toArray()
  const existingIndexNames = new Set(existingIndexes.map((idx: { name: string }) => idx.name))
  
  for (const d of defs) {
    const key = d.metaKey
    if (!key) continue
    
    const idxName = `facet_${key}`
    const cacheKey = `${libraryKey}::${idxName}`
    
    // Prüfe Cache UND MongoDB
    if (ensuredIndexKeys.has(cacheKey)) continue
    if (existingIndexNames.has(idxName)) {
      ensuredIndexKeys.add(cacheKey) // Index existiert bereits in MongoDB
      continue
    }
    
    // Index nur auf Meta-Dokumente (kind: 'meta')
    jobs.push(
      col.createIndex(
        { kind: 1, [key]: 1 },
        { name: idxName, partialFilterExpression: { kind: 'meta' } }
      )
        .then(() => {
          ensuredIndexKeys.add(cacheKey) // Erst nach erfolgreicher Erstellung
        })
        .catch((error: unknown) => {
          // Wenn Index bereits existiert (z.B. durch Race Condition), Cache trotzdem setzen
          const mongoError = error as { code?: number; codeName?: string }
          if (mongoError.code === 85 || mongoError.codeName === 'IndexOptionsConflict') {
            ensuredIndexKeys.add(cacheKey)
          }
          // Andere Fehler ignorieren (werden beim nächsten Aufruf erneut versucht)
        })
    )
  }
  
  await Promise.all(jobs)
}

/**
 * Findet Vektoren nach Filter (ohne Vector Search, für Validierung/Admin-Zwecke).
 * @param ort Index-Ort der Library (Welle P6)
 * @param filter Filter-Beschreibung (`index-filter.ts`)
 * @param limit Maximale Anzahl der Ergebnisse
 * @returns Array von Vector-Dokumenten
 */
export async function findVectorsByFilter(
  ort: IndexOrt,
  filter: IndexFilter,
  limit: number = 100
): Promise<VectorDocument[]> {
  // Reine Lese-Operation - kein Index-Setup benötigt
  const rows = await waehleIndex<Document[]>(ort, {
    mongodb: (col) => col.find(inMongoFilter(filter), { limit, projection: VEKTOR_FELDER }).toArray(),
    postgres: (ix) => ix.finde(filter, { projektion: VEKTOR_FELDER, anzahl: limit }),
  })
  return rows as unknown as VectorDocument[]
}

const VEKTOR_FELDER: Record<string, 1> = {
  _id: 1,
  kind: 1,
  libraryId: 1,
  user: 1,
  fileId: 1,
  fileName: 1,
  chunkIndex: 1,
  text: 1,
  embedding: 1,
  headingContext: 1,
  startChar: 1,
  endChar: 1,
  upsertedAt: 1,
  // Facetten-Metadaten
  year: 1,
  authors: 1,
  region: 1,
  docType: 1,
  source: 1,
  tags: 1,
  topics: 1,
  track: 1,
  speakers: 1,
  date: 1,
  shortTitle: 1,
}

/**
 * Alias für getVectorCollectionName für Kompatibilität.
 * WICHTIG: Diese Funktion wirft einen Fehler, wenn collectionName nicht in Config vorhanden ist.
 * Für Client-Verwendung mit Fallback siehe getCollectionNameForLibrary() in vector-search-index.ts
 * @param library Die Library mit Config
 * @returns Der Collection-Name
 * @throws Error wenn collectionName nicht in Config vorhanden ist
 */
export function getCollectionNameForLibrary(library: Library): string {
  return getVectorCollectionName(library)
}


// --- Galerie-Abfragen je Library (Welle H2) ---------------------------------
// Fuer eine verbundene Library gehen sie an ihre Web-Instanz (`index-web.ts`),
// sonst an die Umsetzung oben. Schnittstellen wie vor H2.

/** Meta-Dokumente fuer die Galerie, mit Sternen und Gesamtzahl (siehe `findDocsLokal`). */
export async function findDocs(ort: IndexOrt, filter: IndexFilter, options: FindDocsOptions = {}): Promise<{ items: DocCardMeta[]; total: number }> {
  return indexLesen(ort, indexWeb.findDocs(filter, options), () => findDocsLokal(ort, filter, options))
}

/** Galerie in Gruppen (siehe `findDocsGroupedLokal`). */
export async function findDocsGrouped(ort: IndexOrt, filter: IndexFilter, options: GroupedOptions): Promise<GroupedResult> {
  return indexLesen(ort, indexWeb.findDocsGrouped(filter, options), () => findDocsGroupedLokal(ort, filter, options))
}

/** Facetten-Werte mit Anzahl (siehe `aggregateFacetsLokal`). */
export async function aggregateFacets(
  ort: IndexOrt,
  filter: IndexFilter,
  defs: Array<{ metaKey: string; type: string; label?: string }>,
  facetSelections: IndexAuswahl = {},
): Promise<Record<string, Array<{ value: string; count: number }>>> {
  return indexLesen(ort, indexWeb.aggregateFacets(filter, defs, facetSelections), () => aggregateFacetsLokal(ort, filter, defs, facetSelections))
}

/** Vorhandene Detail-Ansichtstypen (siehe `distinctViewTypesLokal`). */
export async function distinctViewTypes(ort: IndexOrt): Promise<string[]> {
  return indexLesen(ort, indexWeb.distinctViewTypes(), () => distinctViewTypesLokal(ort))
}

/** Meta-Dokumente nach Datei-Kennung (siehe `getByFileIdsLokal`). */
export async function getByFileIds(ort: IndexOrt, fileIds: string[]): Promise<Map<string, VectorDocument>> {
  return indexLesen(ort, indexWeb.getByFileIds(fileIds), () => getByFileIdsLokal(ort, fileIds))
}
