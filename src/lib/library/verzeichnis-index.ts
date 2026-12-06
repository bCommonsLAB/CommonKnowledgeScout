/**
 * @fileoverview Die Verzeichnis-Schritte, die am Index haengen (ADR 0015, Stufe 1, zweite Welle).
 *
 * @description
 * Embedding-Dateien und Uebersetzungs-Dateien im Twin-Ordner, Medien-Kopien
 * unter `.knowledgescout/medien/` und
 * Veroeffentlichungsstand im Frontmatter der Twins — alle gehen ueber die
 * Dokumente im Index, in Seiten (`ab` / `anzahl`), weil ein Aufrufer mit
 * Zeitlimit nicht die ganze Library in einem Zug schafft. Aufgerufen von
 * `verzeichnis-bestand.ts` und `verzeichnis-nachziehen.ts`.
 *
 * @module library/verzeichnis-index
 */

import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { gleicheEmbeddingsAb, type EmbeddingLauf } from './embedding-bestand'
import { gleicheMedienAb, type MedienLauf } from './medien-bestand'
import { gleicheUebersetzungenAb, type UebersetzungenLauf } from './uebersetzungen-bestand'
import { gleicheVeroeffentlichungAb, type VeroeffentlichungLauf } from './veroeffentlichung-bestand'

/** Dokumente je Aufruf, wenn der Aufrufer nichts nennt. */
export const INDEX_SEITE_VORGABE = 25
export const INDEX_SEITE_MAX = 500

export interface IndexAuswahl {
  /** Nur diese Dokumente (Storage-Ids der Quellen). */
  fileIds?: string[]
  /** Fortsetzen nach dieser `fileId` (`weiterAb` der vorigen Antwort). */
  ab?: string
  anzahl?: number
}

export interface IndexSchritte {
  embeddings?: boolean
  veroeffentlichung?: boolean
  uebersetzungen?: boolean
  medien?: boolean
}

export interface IndexErgebnis {
  embeddings?: EmbeddingLauf
  veroeffentlichung?: VeroeffentlichungLauf
  uebersetzungen?: UebersetzungenLauf
  medien?: MedienLauf
}

export function hatIndexAuswahl(auswahl: IndexAuswahl): boolean {
  return auswahl.fileIds !== undefined || auswahl.ab !== undefined || auswahl.anzahl !== undefined
}

/** Wirft bei einer Auswahl, die sich widerspricht. */
export function pruefeIndexAuswahl(auswahl: IndexAuswahl): void {
  if (auswahl.fileIds && auswahl.ab !== undefined) throw new Error('Entweder fileIds ODER ab angeben')
  if (auswahl.fileIds && auswahl.fileIds.length === 0) throw new Error('fileIds ist leer')
  const { anzahl } = auswahl
  if (anzahl !== undefined && (!Number.isInteger(anzahl) || anzahl < 1 || anzahl > INDEX_SEITE_MAX)) {
    throw new Error(`anzahl muss eine ganze Zahl von 1 bis ${INDEX_SEITE_MAX} sein`)
  }
}

/**
 * Faehrt die genannten Schritte pruefend oder schreibend. Reihenfolge beim
 * Schreiben: erst die Embedding-Dateien, dann das Frontmatter — der
 * Frontmatter-Patch aendert den Aenderungsstand des Twins, an dem die
 * Embedding-Datei ihren Beleg festmacht.
 */
export async function fahreIndexSchritte(args: {
  library: Library
  userEmail: string
  provider: StorageProvider
  schritte: IndexSchritte
  auswahl: IndexAuswahl
  schreiben: boolean
}): Promise<IndexErgebnis> {
  pruefeIndexAuswahl(args.auswahl)
  const seite = {
    library: args.library, provider: args.provider, schreiben: args.schreiben,
    fileIds: args.auswahl.fileIds, ab: args.auswahl.ab, anzahl: args.auswahl.anzahl ?? INDEX_SEITE_VORGABE,
  }
  const ergebnis: IndexErgebnis = {}
  if (args.schritte.embeddings) ergebnis.embeddings = await gleicheEmbeddingsAb(seite)
  if (args.schritte.uebersetzungen) ergebnis.uebersetzungen = await gleicheUebersetzungenAb(seite)
  if (args.schritte.medien) ergebnis.medien = await gleicheMedienAb(seite)
  if (args.schritte.veroeffentlichung) ergebnis.veroeffentlichung = await gleicheVeroeffentlichungAb({ ...seite, userEmail: args.userEmail })
  return ergebnis
}

/** true = nichts offen in dem, was gefahren wurde, und keine weitere Seite. */
export function indexSchritteSauber(ergebnis: IndexErgebnis): boolean {
  const e = ergebnis.embeddings
  const v = ergebnis.veroeffentlichung
  const embeddingsSauber = !e || (e.weiterAb === null && e.zaehler.aktuell === e.zeilen.length)
  const veroeffentlichungSauber = !v || (v.weiterAb === null && v.zaehler.gleich === v.zeilen.length)
  const u = ergebnis.uebersetzungen
  const uebersetzungenSauber = !u || (u.weiterAb === null && u.zaehler.aktuell + u.zaehler.keine === u.zeilen.length)
  const m = ergebnis.medien
  const medienSauber = !m || (m.weiterAb === null && m.zaehler.aktuell + m.zaehler.keine === m.zeilen.length)
  return embeddingsSauber && veroeffentlichungSauber && uebersetzungenSauber && medienSauber
}
