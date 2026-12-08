/**
 * @fileoverview Schaufenster-Eintraege auf eine neue fileId umschreiben.
 *
 * @description
 * Die Vektor-Sammlung (Meta + Chunks, gelesen von `docs`/`doc-meta`) haengt an
 * der Storage-Id der Quelle. Auf Providern mit pfadbasierten Ids aendert ein
 * Umbenennen diese Id — der alte Eintrag blieb stehen, die naechste
 * Transformation legte einen zweiten daneben (Befund 23.09.2026: jede
 * umbenannte Datei doppelt in der oeffentlichen Liste).
 *
 * Umschreiben statt loeschen: Der Eintrag bleibt ohne Re-Ingest sichtbar, die
 * Zahl der Eintraege aendert sich nicht. `_id`s tragen die fileId als Praefix
 * (`<fileId>-meta`, Chunk-Ids), und `_id` ist nicht aenderbar — daher Kopie
 * unter neuer `_id`, dann Loeschen der alten. Eigene Datei: vector-repo.ts ist
 * weit ueber dem Groessen-Limit.
 *
 * @module repositories
 */

import 'server-only'
import type { Document } from 'mongodb'
import { f } from '@/lib/repositories/index-filter'
import { waehleIndex, type IndexOrt } from '@/lib/repositories/index-ort'
import { FileLogger } from '@/lib/debug/logger'

export interface RekeyResult {
  /** Anzahl umgeschriebener Dokumente (Meta + Chunks). 0 = es gab keinen Eintrag. */
  umgeschrieben: number
}

interface RekeySpeicher {
  finde: (fileId: string) => Promise<Document[]>
  gibtEs: (fileId: string) => Promise<boolean>
  fuegeEin: (docs: Document[]) => Promise<void>
  loesche: (fileId: string) => Promise<void>
}

function neueId(alteId: unknown, alteFileId: string, neueFileId: string): unknown {
  if (typeof alteId !== 'string') return alteId
  return alteId.startsWith(alteFileId) ? neueFileId + alteId.slice(alteFileId.length) : alteId
}

/**
 * Schreibt alle Dokumente mit `fileId === alteFileId` auf `neueFileId` um.
 * Liegt unter der neuen fileId schon etwas, wird NICHT gemischt: Fehler, damit
 * der Aufrufer entscheidet (z. B. alten Eintrag bewusst loeschen).
 */
export async function rekeyVectorsFileId(
  ort: IndexOrt,
  alteFileId: string,
  neueFileId: string,
): Promise<RekeyResult> {
  if (alteFileId === neueFileId) return { umgeschrieben: 0 }
  // Unter postgres dieselben Schritte auf `index_dokumente` (Welle P6).
  const speicher = await waehleIndex<RekeySpeicher>(ort, {
    mongodb: async (col) => ({
      finde: (fileId) => col.find({ fileId }).toArray(),
      gibtEs: async (fileId) => (await col.countDocuments({ fileId }, { limit: 1 })) > 0,
      fuegeEin: async (docs) => {
        await col.insertMany(docs)
      },
      loesche: async (fileId) => {
        await col.deleteMany({ fileId })
      },
    }),
    postgres: async (ix) => ({
      finde: (fileId) => ix.finde([f.gleich('fileId', fileId)]),
      gibtEs: async (fileId) => (await ix.zaehle([f.gleich('fileId', fileId)], 1)) > 0,
      fuegeEin: (docs) => ix.fuegeEin(docs),
      loesche: async (fileId) => {
        await ix.loesche([f.gleich('fileId', fileId)])
      },
    }),
  })

  const alt = await speicher.finde(alteFileId)
  if (alt.length === 0) return { umgeschrieben: 0 }

  const vorhanden = (await speicher.gibtEs(neueFileId)) ? 1 : 0
  if (vorhanden > 0) {
    throw new Error(
      `Schaufenster: unter der neuen fileId liegt schon ein Eintrag (${neueFileId}) — alter Eintrag ` +
        `(${alteFileId}, ${alt.length} Dokumente) nicht umgeschrieben; einen der beiden bewusst loeschen`,
    )
  }

  const kopien: Document[] = alt.map((doc) => ({
    ...doc,
    _id: neueId(doc._id, alteFileId, neueFileId),
    fileId: neueFileId,
  }))
  await speicher.fuegeEin(kopien)
  await speicher.loesche(alteFileId)

  FileLogger.info('vector-rekey', 'Schaufenster-Eintrag auf neue fileId umgeschrieben', {
    libraryKey: ort.sammlung, alteFileId, neueFileId, anzahl: kopien.length,
  })
  return { umgeschrieben: kopien.length }
}
