/**
 * @fileoverview Aufschluesselung EINER Library (Welle K6): was in der Vektor-Sammlung auf
 * Dokumente, Textbausteine und Embeddings entfaellt, wie viele Quelldateien
 * die Shadow Twins kennen und was im Blob-Speicher liegt.
 *
 * Anders als die Uebersicht liest das alle Dokumente der Library einmal durch
 * (`$bsonSize`) — deshalb nur auf Anforderung je Library, nie fuer alle.
 *
 * Quelldateien: gezaehlt wird, was erschlossen ist (ein Twin je Quelle). Ein
 * Lauf ueber den Speicher des Owners (OneDrive, Nextcloud …) findet nicht
 * statt; Dateien, die nie erschlossen wurden, kommen hier nicht vor.
 */

import { BlobServiceClient } from '@azure/storage-blob'
import type { Document } from 'mongodb'
import { resolveAzureStorageConfig } from '@/lib/config/azure-storage'
import { getCollection } from '@/lib/mongodb-service'
import { getShadowTwinCollectionName } from '@/lib/repositories/shadow-twin-repo'
import { sanitizeLibraryId } from '@/lib/services/azure-storage-service'
import type { Library } from '@/types/library'

export interface VektorArt {
  /** `meta` (Dokument), `chunk` (Textbaustein), `chapterSummary` — oder was sonst in `kind` steht. */
  art: string
  dokumente: number
  /** Unkomprimierte Groesse aller Dokumente dieser Art. */
  bytes: number
  mitEmbedding: number
  /** Davon Embeddings (Zahlenreihen), unkomprimiert. */
  embeddingBytes: number
  /** Davon Text der Bausteine (`text`), unkomprimiert. */
  textBytes: number
}

export interface LibraryAufschluesselung {
  libraryId: string
  /** null = keine Vektor-Sammlung in der Config. */
  vektoren: { sammlung: string; dimension: number | null; arten: VektorArt[] } | null
  quellen: { anzahl: number; mitGroesse: number; quellBytes: number; twinBytes: number }
  /** null + Grund, wenn kein Blob-Speicher eingerichtet ist. */
  blob: { dateien: number; bytes: number; abgeschnitten: boolean } | null
  blobHinweis: string | null
}

/** Obergrenze der gezaehlten Blob-Dateien; wird sie erreicht, sagt das Ergebnis es. */
export const BLOB_MAX_DATEIEN = 200_000

/** Zahl aus einer Aggregation; alles andere ist ein Fehler, keine 0. */
function n(wert: unknown): number {
  const zahl = typeof wert === 'number' ? wert : Number(wert)
  if (wert === null || wert === undefined || !Number.isFinite(zahl)) throw new Error(`Aufschluesselung: erwartete Zahl, bekam "${String(wert)}"`)
  return zahl
}

async function vektorenLesen(library: Library): Promise<LibraryAufschluesselung['vektoren']> {
  const sammlung = library.config?.chat?.vectorStore?.collectionName
  if (typeof sammlung !== 'string' || sammlung.trim() === '') return null
  const col = await getCollection<Document>(sammlung)
  const hatEmbedding: Document = { $isArray: '$embedding' }
  const rows = await col
    .aggregate<Document>(
      [
        { $match: { libraryId: library.id } },
        {
          $group: {
            _id: '$kind',
            dokumente: { $sum: 1 },
            bytes: { $sum: { $bsonSize: '$$ROOT' } },
            mitEmbedding: { $sum: { $cond: [hatEmbedding, 1, 0] } },
            embeddingBytes: { $sum: { $cond: [hatEmbedding, { $bsonSize: { e: '$embedding' } }, 0] } },
            textBytes: { $sum: { $cond: [{ $eq: [{ $type: '$text' }, 'string'] }, { $strLenBytes: '$text' }, 0] } },
          },
        },
      ],
      { allowDiskUse: true },
    )
    .toArray()
  const arten = rows
    .map((r): VektorArt => ({
      // Fehlt `kind`, wird das so benannt — nicht als Textbaustein mitgezaehlt.
      art: typeof r._id === 'string' && r._id !== '' ? r._id : '(ohne kind)',
      dokumente: n(r.dokumente),
      bytes: n(r.bytes),
      mitEmbedding: n(r.mitEmbedding),
      embeddingBytes: n(r.embeddingBytes),
      textBytes: n(r.textBytes),
    }))
    .sort((a, b) => b.bytes - a.bytes)
  const probe = await col.findOne({ libraryId: library.id, embedding: { $type: 'array' } }, { projection: { embedding: 1 } })
  const dimension = Array.isArray(probe?.embedding) ? probe.embedding.length : null
  return { sammlung, dimension, arten }
}

async function quellenLesen(libraryId: string): Promise<LibraryAufschluesselung['quellen']> {
  const col = await getCollection<Document>(getShadowTwinCollectionName(libraryId))
  // `sourceSize` fehlt bei Bestand, der seit der Quellkennung nicht neu erschlossen wurde.
  const istZahl: Document = { $in: [{ $type: '$sourceSize' }, ['int', 'long', 'double']] }
  const row = await col
    .aggregate<Document>(
      [
        {
          $group: {
            _id: null,
            anzahl: { $sum: 1 },
            mitGroesse: { $sum: { $cond: [istZahl, 1, 0] } },
            quellBytes: { $sum: { $cond: [istZahl, '$sourceSize', 0] } },
            twinBytes: { $sum: { $bsonSize: '$$ROOT' } },
          },
        },
      ],
      { allowDiskUse: true },
    )
    .next()
  if (!row) return { anzahl: 0, mitGroesse: 0, quellBytes: 0, twinBytes: 0 }
  return { anzahl: n(row.anzahl), mitGroesse: n(row.mitGroesse), quellBytes: n(row.quellBytes), twinBytes: n(row.twinBytes) }
}

async function blobLesen(library: Library): Promise<Pick<LibraryAufschluesselung, 'blob' | 'blobHinweis'>> {
  const config = resolveAzureStorageConfig(library.config)
  if (!config) return { blob: null, blobHinweis: 'Kein Blob-Speicher eingerichtet (weder an der Library noch am Server).' }
  const container = BlobServiceClient.fromConnectionString(config.connectionString).getContainerClient(config.containerName)
  let dateien = 0
  let bytes = 0
  let abgeschnitten = false
  for await (const blob of container.listBlobsFlat({ prefix: `${sanitizeLibraryId(library.id)}/` })) {
    if (dateien >= BLOB_MAX_DATEIEN) {
      abgeschnitten = true
      break
    }
    dateien += 1
    bytes += blob.properties.contentLength ?? 0
  }
  return { blob: { dateien, bytes, abgeschnitten }, blobHinweis: null }
}

export async function libraryAufschluesseln(library: Library): Promise<LibraryAufschluesselung> {
  const [vektoren, quellen, blob] = await Promise.all([vektorenLesen(library), quellenLesen(library.id), blobLesen(library)])
  return { libraryId: library.id, vektoren, quellen, ...blob }
}
