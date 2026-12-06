/**
 * @fileoverview Embedding-Datei und Veroeffentlichungsstand nach Ingest und Publizieren nachziehen (ADR 0015).
 *
 * @description
 * Stufe 1 schrieb Embedding-Dateien und den Veroeffentlichungsstand im
 * Frontmatter der Twins nur von Hand (`verzeichnis_schreiben`). Seit Stufe 2
 * ziehen die Stellen, die den Index aendern, die betroffenen Dokumente selbst
 * nach: der Ingest (Embedding-Datei und Frontmatter), das Publizieren und
 * Zurueckziehen (nur Frontmatter), das Herausnehmen aus dem Index
 * (`indexed: false`) und — seit den Resten der Stufe 2 — das Uebersetzen und
 * die Hand-Korrektur einer Uebersetzung (`uebersetzungen.json`, auch beim Ingest). Es ist derselbe Weg wie `verzeichnis_schreiben`
 * (`fahreIndexSchritte`), nur auf die genannten Dokumente begrenzt.
 *
 * Scheitert das Nachziehen, bleibt die Aenderung am Index gueltig (wie bei
 * der Library-Datei, `library-datei-format.md` §6): Das Ergebnis nennt den
 * Grund, er steht im Log, und `verzeichnis_pruefen` zeigt den Abstand. Kein
 * stilles Auslassen.
 *
 * @module library/verzeichnis-nachziehen
 */

import { FileLogger } from '@/lib/debug/logger'
import { twinBestandExportOffen } from '@/lib/shadow-twin/shadow-twin-config'
import { getServerProvider } from '@/lib/storage/server-provider'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { INDEX_SEITE_MAX, fahreIndexSchritte, type IndexErgebnis } from './verzeichnis-index'

/** Was den Nachzug ausloest; bestimmt die Schritte. */
export type NachzugAnlass = 'ingest' | 'publizieren' | 'index-entfernt' | 'uebersetzt'

/** Welche Index-Schritte ein Anlass faehrt. */
export function schritteFuer(anlass: NachzugAnlass): { embeddings: boolean; veroeffentlichung: boolean; uebersetzungen: boolean; medien: boolean } {
  switch (anlass) {
    case 'ingest': return { embeddings: true, veroeffentlichung: true, uebersetzungen: true, medien: true }
    case 'publizieren': return { embeddings: false, veroeffentlichung: true, uebersetzungen: false, medien: false }
    case 'index-entfernt': return { embeddings: false, veroeffentlichung: true, uebersetzungen: false, medien: false }
    case 'uebersetzt': return { embeddings: false, veroeffentlichung: false, uebersetzungen: true, medien: false }
  }
}

export interface NachzugZeile {
  fileId: string
  /** Embedding-Datei (nur beim Ingest): Stand vor dem Schreiben und was geschah. */
  embedding?: { stand: string; aktion?: string; grund?: string }
  /** Frontmatter: Stand vor dem Schreiben und was geschah. */
  veroeffentlichung?: { stand: string; geschrieben: boolean; grund?: string }
  /** `uebersetzungen.json` (Ingest, Uebersetzen): Stand vor dem Schreiben und was geschah. */
  uebersetzungen?: { stand: string; aktion?: string; grund?: string }
  /** Kopien der verwiesenen Medien (Ingest): Stand vor dem Ablegen, abgelegte Zahl, fehlende Medien. */
  medien?: { stand: string; abgelegt?: number; mediumFehlt?: string[]; grund?: string }
}

export type VerzeichnisNachzug =
  /** `offen`: Dokumente, bei denen etwas nicht geschrieben wurde (Grund in der Zeile). */
  | { nachgezogen: true; anlass: NachzugAnlass; zeilen: NachzugZeile[]; offen: number }
  | { nachgezogen: false; anlass: NachzugAnlass; fileIds: string[]; grund: string }

function zeilenAus(fileIds: string[], ergebnis: IndexErgebnis): NachzugZeile[] {
  const je = new Map<string, NachzugZeile>(fileIds.map((fileId) => [fileId, { fileId }]))
  for (const z of ergebnis.embeddings?.zeilen ?? []) {
    const zeile = je.get(z.fileId) ?? { fileId: z.fileId }
    zeile.embedding = { stand: z.stand, ...(z.aktion ? { aktion: z.aktion } : {}), ...(z.grund ? { grund: z.grund } : {}) }
    je.set(z.fileId, zeile)
  }
  for (const z of ergebnis.veroeffentlichung?.zeilen ?? []) {
    const zeile = je.get(z.fileId) ?? { fileId: z.fileId }
    zeile.veroeffentlichung = { stand: z.stand, geschrieben: z.geschrieben === 'twin_folder', ...(z.grund ? { grund: z.grund } : {}) }
    je.set(z.fileId, zeile)
  }
  for (const z of ergebnis.uebersetzungen?.zeilen ?? []) {
    const zeile = je.get(z.fileId) ?? { fileId: z.fileId }
    zeile.uebersetzungen = { stand: z.stand, ...(z.aktion ? { aktion: z.aktion } : {}), ...(z.grund ? { grund: z.grund } : {}) }
    je.set(z.fileId, zeile)
  }
  for (const z of ergebnis.medien?.zeilen ?? []) {
    if (z.fileId === null) continue // Einstellungen: nur im Lauf ueber die ganze Library
    const zeile = je.get(z.fileId) ?? { fileId: z.fileId }
    zeile.medien = { stand: z.stand, ...(z.abgelegt ? { abgelegt: z.abgelegt } : {}), ...(z.mediumFehlt ? { mediumFehlt: z.mediumFehlt } : {}), ...(z.grund ? { grund: z.grund } : {}) }
    je.set(z.fileId, zeile)
  }
  return [...je.values()]
}

/**
 * Zieht die Dateien der genannten Dokumente im Verzeichnis nach, je Anlass
 * die Schritte aus {@link schritteFuer}. Wirft nicht: Das Ergebnis geht in
 * die Antwort bzw. das Log des Aufrufers.
 */
export async function zieheVerzeichnisNach(args: {
  library: Library
  userEmail: string
  fileIds: string[]
  anlass: NachzugAnlass
  provider?: StorageProvider
}): Promise<VerzeichnisNachzug> {
  const { library, anlass } = args
  const fileIds = [...new Set(args.fileIds)]
  const misslungen = (grund: string): VerzeichnisNachzug => {
    FileLogger.warn('verzeichnis-nachziehen', 'Verzeichnis nicht nachgezogen', { libraryId: library.id, anlass, fileIds, grund })
    return { nachgezogen: false, anlass, fileIds, grund }
  }
  if (fileIds.length === 0) return { nachgezogen: true, anlass, zeilen: [], offen: 0 }
  if (twinBestandExportOffen(library)) {
    return misslungen('Twins liegen noch nicht im Verzeichnis (twins.exportOffen) — erst verzeichnis_schreiben twins: "exportieren"')
  }
  try {
    const provider = args.provider ?? await getServerProvider(args.userEmail, library.id)
    const zeilen: NachzugZeile[] = []
    for (let i = 0; i < fileIds.length; i += INDEX_SEITE_MAX) {
      const teil = fileIds.slice(i, i + INDEX_SEITE_MAX)
      const ergebnis = await fahreIndexSchritte({
        library, userEmail: args.userEmail, provider, schreiben: true,
        schritte: schritteFuer(anlass),
        auswahl: { fileIds: teil, anzahl: teil.length },
      })
      zeilen.push(...zeilenAus(teil, ergebnis))
    }
    const offen = zeilen.filter((z) =>
      z.embedding?.stand === 'fehler' || z.embedding?.stand === 'nicht-belegbar'
      || z.veroeffentlichung?.stand === 'fehler' || z.veroeffentlichung?.stand === 'datei-fehlt'
      || (z.veroeffentlichung?.stand === 'abweichend' && !z.veroeffentlichung.geschrieben)
      || z.uebersetzungen?.stand === 'fehler' || z.uebersetzungen?.stand === 'nicht-zuordenbar' || z.uebersetzungen?.stand === 'nur-datei'
      || z.medien?.stand === 'fehler' || z.medien?.stand === 'medium-fehlt' || z.medien?.stand === 'nicht-zuordenbar')
    if (offen.length > 0) {
      FileLogger.warn('verzeichnis-nachziehen', 'Verzeichnis nur teilweise nachgezogen', { libraryId: library.id, anlass, offen })
    }
    return { nachgezogen: true, anlass, zeilen, offen: offen.length }
  } catch (error) {
    return misslungen(error instanceof Error ? error.message : String(error))
  }
}
