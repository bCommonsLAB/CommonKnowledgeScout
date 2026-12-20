/**
 * @fileoverview Migration der Chat-Konfiguration einer Library
 * (`vectorStore.collectionName`, `embeddings.dimensions`, Alt-Felder).
 *
 * @description
 * Laeuft beim Laden des Chat-Kontexts (`loader.ts`), wenn einer Library diese
 * Felder fehlen. Gespeichert wird AUSSCHLIESSLICH im Konto des Owners, das
 * Konto wird aus der Datenbank ermittelt. Die E-Mail der besuchenden Person
 * spielt keine Rolle: Bis 20.12.2026 wurde mit ihr gespeichert, und
 * `updateLibrary` haengte die Library dabei an ihr Konto an — die Person galt
 * danach als Owner (Befund aus PR #635). Ohne ermittelbaren Owner wird laut
 * gemeldet und nicht gespeichert.
 */

import 'server-only'
import type { Library } from '@/types/library'
import { LibraryService } from '@/lib/services/library-service'
import { findOwnerEmailByLibraryId } from '@/lib/repositories/libraries-repo'
import { computeDocMetaCollectionName } from '@/lib/repositories/doc-meta-repo'
import { libraryDateiNachSpeichern } from '@/lib/library/library-datei-nachziehen'

type Strategie = 'per_library' | 'per_tenant'

/** True, wenn der Library Felder der Chat-Konfiguration fehlen oder Alt-Felder stehen. */
export function needsLibraryMigration(library: Library): boolean {
  return !library.config?.chat?.vectorStore?.collectionName ||
    !library.config?.chat?.embeddings?.dimensions ||
    !!(library.config?.chat?.vectorStore as { indexOverride?: string })?.indexOverride
}

function strategie(): Strategie {
  return process.env.DOCMETA_COLLECTION_STRATEGY === 'per_tenant' ? 'per_tenant' : 'per_library'
}

/** Owner aus der Datenbank; null mit Fehlermeldung, wenn keiner ermittelbar ist. */
async function ownerEmail(libraryId: string): Promise<string | null> {
  try {
    const email = await findOwnerEmailByLibraryId(libraryId)
    if (!email) console.error('[migrateLibraryConfig] Kein Owner-Konto zur Library gefunden:', libraryId)
    return email
  } catch (error) {
    console.error('[migrateLibraryConfig] Owner-Suche fehlgeschlagen:', libraryId, error)
    return null
  }
}

async function dimensionenFuer(library: Library): Promise<number> {
  const embeddings = library.config?.chat?.embeddings
  if (embeddings?.dimensions) return embeddings.dimensions
  const { getDefaultEmbeddings } = await import('@/lib/chat/config')
  const defaults = getDefaultEmbeddings()
  const model = embeddings?.embeddingModel || defaults.embeddingModel
  return model.includes('text-embedding-3-large') ? 3072 : defaults.dimensions
}

async function migrierteFassung(library: Library, collectionName: string): Promise<Library> {
  const embeddings = library.config?.chat?.embeddings
  const dimensions = await dimensionenFuer(library)
  const vectorStore: Record<string, unknown> = { ...(library.config?.chat?.vectorStore || {}), collectionName }
  delete vectorStore.indexOverride
  delete vectorStore.indexName
  return {
    ...library,
    config: {
      ...library.config,
      chat: {
        ...library.config?.chat,
        vectorStore,
        embeddings: {
          embeddingModel: embeddings?.embeddingModel || 'voyage-3-large',
          chunkSize: embeddings?.chunkSize || 1000,
          chunkOverlap: embeddings?.chunkOverlap || 200,
          dimensions,
        },
      },
    },
  } as Library
}

/**
 * Migriert die Chat-Konfiguration und speichert sie im Konto des Owners.
 * Ohne Owner: nicht speichern. Bei `per_library` haengt der Collection-Name
 * nicht an der E-Mail, die Fassung wird dann nur im Speicher migriert; bei
 * `per_tenant` bleibt die Library unveraendert (kein Name aus falscher E-Mail).
 */
export async function migrateLibraryConfig(library: Library): Promise<Library> {
  const hatCollection = !!library.config?.chat?.vectorStore?.collectionName
  const hatDimensionen = !!library.config?.chat?.embeddings?.dimensions
  if (hatCollection && hatDimensionen) return library

  const owner = await ownerEmail(library.id)
  const strat = strategie()
  if (!owner) {
    console.error('[migrateLibraryConfig] Migration NICHT gespeichert (kein Owner):', library.id, { strategie: strat })
    if (strat === 'per_tenant') return library
    return migrierteFassung(library, computeDocMetaCollectionName('', library.id, 'per_library'))
  }

  const collectionName = library.config?.chat?.vectorStore?.collectionName
    || computeDocMetaCollectionName(owner, library.id, strat)
  const migriert = await migrierteFassung(library, collectionName)
  await LibraryService.getInstance().updateLibrary(owner, migriert)
  await libraryDateiNachSpeichern(owner, library.id)
  console.log('[migrateLibraryConfig] Migration im Owner-Konto gespeichert:', library.id, { collectionName })
  return migriert
}
