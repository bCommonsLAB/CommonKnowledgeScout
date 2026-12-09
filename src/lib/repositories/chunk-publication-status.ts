/**
 * Veroeffentlichungs-Status als Spiegel an den Chunks (Befund 06.11.2026).
 *
 * Der Status eines Dokuments (`docMetaJson.publication.status` am
 * Meta-Dokument) entscheidet, was Gaeste sehen. Fuer die Vektorsuche brauchte
 * der Gast-Filter bisher eine Liste aller Entwurfs-Ids (`fileId: { $nin }`),
 * vor jeder Frage neu abgefragt und mit der Zahl der Entwuerfe wachsend.
 * Stattdessen tragen Chunks und Kapitel-Zusammenfassungen jetzt
 * `publicationStatus` ('draft' | 'published') und der Filter prueft EIN Feld.
 *
 * Schreiber: `setDocPublication` (Publish-API), der Ingest (nach
 * `upsertVectorMeta`) und `scripts/mirror-publication-status-to-chunks.ts`
 * fuer den Bestand. Regel wie am Meta-Dokument: kein Status = sichtbar, also
 * 'published'.
 */

import 'server-only'
import type { Document } from 'mongodb'
import { f } from './index-filter'
import { indexSchreiben, waehleIndex, type IndexOrt } from './index-ort'
import { indexWebSchreiben } from './index-web'

export type PublicationStatus = 'draft' | 'published'

/** Vektor-Dokumente, die den Status als Spiegel tragen (nicht `meta`). */
export const CHUNK_KINDS: readonly string[] = ['chunk', 'chapterSummary']

/**
 * Spiegel-Status aus `docMetaJson` lesen — nur 'draft' ist ein Entwurf, alles
 * andere (auch fehlend) ist sichtbar. Seit Welle F3 (E16) ist der Spiegel
 * auch fuer eine interne Datei 'draft': Ihre Chunks sehen nur, wer Entwuerfe
 * sieht (`canSeeDrafts`: Owner, Mitglieder, freigegebene Leser) — derselbe
 * Kreis wie in der Galerie
 * (`publicationVisibilityFilter`). Das Feld am Chunk heisst weiter
 * `publicationStatus`, damit der Suchindex unveraendert bleibt.
 */
export function publicationStatusAus(docMetaJson: Record<string, unknown> | undefined | null): PublicationStatus {
  if (docMetaJson?.freigabe === 'intern') return 'draft'
  const pub = docMetaJson?.publication
  if (pub && typeof pub === 'object' && (pub as { status?: unknown }).status === 'draft') return 'draft'
  return 'published'
}

/** Filter und Update fuer `updateMany` — pure, damit Skript und Repo dieselbe Form schreiben. */
export function chunkPublicationUpdate(fileId: string, status: PublicationStatus): { filter: Document; update: Document } {
  return {
    filter: { fileId, kind: { $in: [...CHUNK_KINDS] } },
    update: { $set: { publicationStatus: status } },
  }
}

/**
 * Setzt den Status an allen Chunks und Kapitel-Zusammenfassungen einer Quelle; liefert die Zahl der getroffenen Dokumente.
 * Welle H4b-4: Fuer eine verbundene Library liest die Web-Instanz den Status aus IHREM Meta-Dokument
 * (`index.statusSpiegeln`); weicht er von `status` ab, wirft das.
 */
export async function setChunkPublicationStatus(ort: IndexOrt, fileId: string, status: PublicationStatus): Promise<number> {
  return indexSchreiben(ort, indexWebSchreiben.statusSpiegeln(fileId, status), () => waehleIndex(ort, {
    mongodb: async (col) => {
      const { filter, update } = chunkPublicationUpdate(fileId, status)
      const res = await col.updateMany(filter, update)
      return res.matchedCount
    },
    postgres: async (ix) =>
      (await ix.setze([f.gleich('fileId', fileId), f.einer('kind', [...CHUNK_KINDS])], { publicationStatus: status }, [], true)).getroffen,
  }))
}
