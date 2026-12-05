/**
 * @fileoverview Laedt alle Abschnitte einer Library als Quellen (Test C, Export).
 *
 * @description
 * Gleicher Filter wie der Chunk-Retriever im Story-Modus: `buildFilters` ohne
 * Facettenwahl, erzeugte Webseiten ausgeschlossen, dann
 * `buildVectorSearchFilter` — hier als normale Abfrage statt `$vectorSearch`.
 * Jeder Abschnitt wird zu einer `RetrievedSource` wie in
 * `retrievers/chunks.ts`; fehlende Facettenwerte kommen aus den
 * Meta-Dokumenten (`ergaenzeFacettenAusMeta`, wie im Orchestrator).
 *
 * Mit `mitVektoren` liest die Funktion auch die gespeicherten Vektoren des
 * Referenzmodells, normalisiert sie sofort (Float32) und haelt sie nur im
 * Speicher; in die Stichprobe kommen sie nicht.
 */

import type { Document } from 'mongodb'
import type { LibraryChatContext } from '@/lib/chat/loader'
import { buildFilters, buildVectorSearchFilter } from '@/lib/chat/common/filters'
import { applyWebsiteExclusionToChunkFilter } from '@/lib/chat/website-ausschluss'
import { extractFacetMetadata } from '@/lib/chat/retrievers/metadata-extractor'
import { ergaenzeFacettenAusMeta } from '@/lib/chat/facetten-aus-meta'
import { getCollectionNameForLibrary, getCollectionOnly } from '@/lib/repositories/vector-repo'
import { normalisiereVektor } from '@/lib/lokal-modelle/vektorsuche'
import type { RetrievedSource } from '@/types/retriever'

type FacetDefs = Parameters<typeof extractFacetMetadata>[1]

const zahl = (v: unknown) => (typeof v === 'number' ? v : undefined)
const text = (v: unknown) => (typeof v === 'string' ? v : undefined)

/** Abschnitt → Quelle, Felder wie im Chunk-Retriever. */
export function abschnittAlsQuelle(doc: Document, facetDefs: FacetDefs): RetrievedSource {
  const fileId = text(doc.fileId)
  if (!fileId) throw new Error(`Abschnitt ${String(doc._id)} ohne fileId`)
  const facetten = extractFacetMetadata(doc as Record<string, unknown>, facetDefs)
  const quelle: RetrievedSource = {
    id: String(doc._id),
    fileId,
    fileName: text(doc.fileName),
    chunkIndex: zahl(doc.chunkIndex),
    text: text(doc.text) ?? '',
    sourceType: text(doc.sourceType) as RetrievedSource['sourceType'],
    slidePageNum: zahl(doc.slidePageNum),
    slideTitle: text(doc.slideTitle),
    chapterTitle: text(doc.chapterTitle),
    chapterOrder: zahl(doc.chapterOrder),
    anhangIndex: zahl(doc.anhangIndex),
    anhangQuelle: text(doc.anhangQuelle),
    ...(zahl(doc.page) !== undefined ? { page: zahl(doc.page) } : {}),
    metadata: Object.keys(facetten).length > 0 ? facetten : undefined,
  }
  // undefined-Felder weglassen, damit die Stichprobe schlank bleibt
  return Object.fromEntries(Object.entries(quelle).filter(([, v]) => v !== undefined)) as unknown as RetrievedSource
}

export interface GeladeneAbschnitte {
  quellen: RetrievedSource[]
  /** Nur mit `mitVektoren`: normalisierte Referenzvektoren, gleiche Reihenfolge wie `quellen`. */
  vektoren: Float32Array[]
}

export async function ladeAbschnitte(args: {
  ctx: LibraryChatContext
  userEmail: string
  facetDefs: FacetDefs
  mitVektoren: boolean
  dimension: number
}): Promise<GeladeneAbschnitte> {
  const { ctx, userEmail, facetDefs } = args
  const libraryId = ctx.library.id
  const libraryKey = getCollectionNameForLibrary(ctx.library)
  const built = buildFilters(new URL('http://lokal-modelle.local/'), ctx.library, userEmail, libraryId, 'chunk')
  await applyWebsiteExclusionToChunkFilter(built.mongo as Record<string, unknown>, libraryKey, libraryId)
  const filter = buildVectorSearchFilter(libraryId, userEmail, 'chunk', built.mongo)

  const col = await getCollectionOnly(libraryKey)
  const cursor = col.find(filter, args.mitVektoren ? {} : { projection: { embedding: 0 } })
  const quellen: RetrievedSource[] = []
  const vektoren: Float32Array[] = []
  for await (const doc of cursor) {
    const quelle = abschnittAlsQuelle(doc, facetDefs)
    if (!quelle.text) continue
    if (args.mitVektoren) {
      const v: unknown = doc.embedding
      if (!Array.isArray(v) || v.length !== args.dimension) {
        throw new Error(`Abschnitt ${quelle.id}: gespeicherter Vektor fehlt oder hat nicht die Dimension ${args.dimension}`)
      }
      vektoren.push(normalisiereVektor(v as number[]))
    }
    quellen.push(quelle)
  }
  if (quellen.length === 0) throw new Error(`Library ${libraryId}: keine Abschnitte (kind: chunk) gefunden`)
  const ergaenzung = await ergaenzeFacettenAusMeta(quellen, facetDefs, libraryKey, libraryId)
  if (ergaenzung.ergaenzt > 0) console.log(`[c-stichprobe] Facettenwerte aus Meta-Dokumenten ergaenzt: ${ergaenzung.ergaenzt}`)
  return { quellen, vektoren }
}
