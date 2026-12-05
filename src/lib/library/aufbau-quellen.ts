/**
 * @fileoverview Quellen einer Sammeldatei beim Aufbau aus dem Ordner vermerken (ADR 0015, Stufe 2).
 *
 * @description
 * Der Ingest findet die Quellen einer Sammeldatei ueber `compositeSources` am
 * Twin in der Datenbank (`ladeGeordneteQuellen`). Daraus rechnet er Anhaenge
 * (PDF-Quellen, Untertitel mit `attachments_subtitles`), Folienbilder und Cover.
 * Das Feld schreibt sonst nur der Transformations-Job. Beim Aufbau aus dem
 * Ordner gibt es keinen Job — ohne diesen Schritt fehlten die Anhaenge (Befund
 * der Probe 05.12.2026: 31 von 36 Dokumenten ohne „Untertitel von YouTube").
 *
 * Die Quellen stehen als `_source_files` im Frontmatter der Twin-Datei. Sie
 * werden wie im Job aufgeloest (`findCompositeSourceItems`: im Ordner der
 * Sammeldatei, mit Pfad auch ab der Library-Wurzel). Fehlt eine Quelle im
 * Ordner, ist das ein Fehler — nichts wird still weggelassen.
 *
 * @module library/aufbau-quellen
 */

import { parseCompositeSourceEntry } from '@/lib/creation/composite-source-entry'
import { parseCompositeSourceFilesFromMeta } from '@/lib/creation/composite-source-files-meta'
import { findCompositeSourceItems } from '@/lib/creation/composite-source-path'
import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { merkeSammeldateiQuellen } from '@/lib/shadow-twin/sammeldatei-abhaengigkeit'
import type { StorageProvider } from '@/lib/storage/types'

export interface QuellenAuftrag {
  libraryId: string
  userEmail: string
  provider: StorageProvider
  sourceId: string
  sourceName: string
  /** Ordner der Sammeldatei im Speicher. */
  parentId: string
  /** Twin-Datei, aus der aufgebaut wird. */
  twinMarkdown: string
}

/**
 * Vermerkt die Quellen aus `_source_files` am Twin der Sammeldatei. Ohne
 * `_source_files` (keine Sammeldatei) geschieht nichts. Rueckgabe: Zahl der Quellen.
 */
export async function vermerkeQuellenAusTwin(auftrag: QuellenAuftrag): Promise<number> {
  const namen = parseCompositeSourceFilesFromMeta(parseFrontmatter(auftrag.twinMarkdown).meta)
  if (namen.length === 0) return 0
  const eintraege = namen.map(parseCompositeSourceEntry)
  const gefunden = await findCompositeSourceItems(auftrag.provider, auftrag.parentId, eintraege)
  const fehlen = eintraege.filter((e) => !gefunden.has(e.raw)).map((e) => e.raw)
  if (fehlen.length > 0) {
    throw new Error(`Quelle(n) der Sammeldatei nicht im Ordner: ${fehlen.join(', ')}`)
  }
  const quellenIds = eintraege.map((e) => {
    const item = gefunden.get(e.raw)
    if (!item) throw new Error(`Quelle "${e.raw}" verloren`)
    return item.id
  })
  await merkeSammeldateiQuellen({
    libraryId: auftrag.libraryId, userEmail: auftrag.userEmail, sourceId: auftrag.sourceId,
    sourceName: auftrag.sourceName, parentId: auftrag.parentId, quellenIds,
  })
  return quellenIds.length
}
