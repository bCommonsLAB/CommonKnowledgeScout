/**
 * @fileoverview Gemeinsame Bausteine der Erschliessungs-Werkzeuge (Welle 5).
 *
 * @description
 * Quell-Aufloesung (einzeln UND als Stapel, Pilot-Wunschliste C3),
 * Standard-Template-Zwang und das Stapel-Ergebnisformat. Aus
 * `tools-erschliessen.ts` ausgelagert (200-Zeilen-Regel).
 *
 * Stapel-Semantik: Fehler EINER Quelle brechen den Stapel nicht ab —
 * jede Zeile traegt ihr eigenes Ergebnis (jobId ODER fehler), damit der
 * Agent gezielt nachfassen kann statt blind neu zu starten.
 *
 * @module mcp
 */

import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { resolveItemByPath } from './resolve-folder'

export const JOB_HINWEIS =
  'Job laeuft im Hintergrund (External-Jobs-Worker im KS-Server) — Status mit job_status abfragen; danach abdeckung_scannen (Teilbaum).'

export interface ResolvedSource {
  itemId: string
  parentId: string
  name: string
  mimeType?: string
  /** Pfad relativ zum gesammelten Ordner (nur aus `sammleOrdnerQuellen`). */
  pfad?: string
}

export async function resolveSourceItem(
  provider: StorageProvider,
  sourceId?: string,
  quellPfad?: string,
): Promise<ResolvedSource> {
  if (sourceId && quellPfad) throw new Error('Entweder sourceId ODER quellPfad angeben — nicht beides')
  if (quellPfad) {
    const item = await resolveItemByPath(provider, quellPfad, 'file')
    return { itemId: item.id, parentId: item.parentFolderId, name: item.name }
  }
  if (!sourceId) throw new Error('sourceId oder quellPfad ist Pflicht')
  const item = await provider.getItemById(sourceId)
  if (!item || item.type !== 'file') throw new Error(`${sourceId} ist keine Datei`)
  return { itemId: item.id, parentId: item.parentId, name: item.metadata.name }
}

/**
 * Standard-LLM-Modell der Library fuer die Template-Transformation.
 *
 * Dasselbe Feld, aus dem die Werkbank ihres zieht
 * (`file-preview.tsx` → `secretaryService.llmModel`) — die Bruecke verhaelt
 * sich exakt wie der Knopf, und zwar OHNE Wahlmoeglichkeit im Aufruf: Der
 * Client entscheidet die Vorlage, der Betreiber das Modell.
 *
 * Kein Wurf bei fehlender Konfiguration: Bibliotheken ohne eigenes Modell
 * laufen heute ueber den Default des Secretary, und den abzuschneiden waere
 * eine Verhaltensaenderung, die niemand bestellt hat. Aber der Aufrufer
 * ERFAEHRT es — siehe {@link modellHinweis}: Am 28.08.2026 stand dieser
 * Default tagelang auf einer ungueltigen Modell-Id, und niemand konnte es
 * sehen.
 */
export function standardLlmModell(library: Library): string | undefined {
  return library.config?.secretaryService?.llmModel?.trim() || undefined
}

/**
 * Sagt dem Aufrufer, welches Modell die Library vorgibt — und warnt, wenn
 * keines gesetzt ist. Eine Modellwahl im AUFRUF gibt es bewusst nicht
 * (Owner-Entscheid 28.08.2026): Der Client waehlt die Vorlage, das Modell
 * gehoert dem Betreiber der Library.
 */
export function modellHinweis(modell: string | undefined): string {
  if (modell) {
    return `LLM-Modell aus der Library-Konfiguration: ${modell}. Nicht je Aufruf waehlbar.`
  }
  return (
    'KEIN LLM-Modell in der Library konfiguriert (Einstellungen → Secretary → ' +
    'Standard-LLM-Modell). Der Secretary nimmt dann seinen eigenen Default, der von hier aus ' +
    'nicht einsehbar ist; am 28.08.2026 war er ungueltig und jede Transformation starb nach ' +
    '~100 ms. Das behebt NUR der Betreiber in den Einstellungen — nicht der Agent.'
  )
}

export function standardTemplate(library: Library): string {
  const template = library.config?.secretaryService?.template?.trim() ?? ''
  if (template === '') {
    throw new Error(
      'Kein Standard-Template in der Library konfiguriert (Einstellungen → Secretary) — template explizit angeben',
    )
  }
  return template
}

/** Ergebnis-Zeile eines Stapels: gestartet ODER gescheitert, nie beides. */
export interface BatchRow {
  quelle: string
  jobId?: string
  fehler?: string
  /**
   * W9: Warum dieser Job das Extract-Gate uebergeht (oder nicht). Steht in
   * der Antwort, damit eine automatisch erkannte Alt-Format-Familie SICHTBAR
   * ist — eine stille Korrektur waere derselbe Fehler in gruen.
   */
  erzwungen?: string
  /** Auskunft, die den Start nicht verhindert, aber der Aufrufer wissen sollte. */
  hinweis?: string
  /** Nur Audio: was nach der Transkription kommt (Pruefung und Sprecher im Reiter „Korrektur"). */
  transkription?: { naechsterSchritt: string }
  /** E16/F2: Freigabe, mit der der Auftrag laeuft (`bruecke-freigabe.ts`). */
  freigabe?: string
}

/**
 * Fuehrt `start` fuer jede Quelle des Aufrufs aus (einzeln via
 * sourceId/quellPfad oder Stapel via sourceIds) und sammelt die Ergebnisse.
 */
export async function runForSources(args: {
  provider: StorageProvider
  sourceId?: string
  quellPfad?: string
  sourceIds?: string[]
  /** Liefert die jobId — oder sie plus Zusatzangaben fuer die Ergebniszeile. */
  start: (source: ResolvedSource) => Promise<string | Omit<BatchRow, 'quelle' | 'fehler'> & { jobId: string }>
}): Promise<{ zeilen: BatchRow[]; gestartet: number; gescheitert: number }> {
  const { provider, sourceId, quellPfad, sourceIds, start } = args
  const hasSingle = Boolean(sourceId) || Boolean(quellPfad)
  const hasBatch = Array.isArray(sourceIds) && sourceIds.length > 0
  if (hasSingle && hasBatch) throw new Error('Entweder sourceId/quellPfad ODER sourceIds — nicht beides')
  if (!hasSingle && !hasBatch) throw new Error('sourceId, quellPfad oder sourceIds ist Pflicht')

  const zeilen: BatchRow[] = []
  const targets: Array<{ sourceId?: string; quellPfad?: string }> = hasBatch
    ? (sourceIds ?? []).map((id) => ({ sourceId: id }))
    : [{ sourceId, quellPfad }]

  for (const target of targets) {
    let name = target.sourceId ?? target.quellPfad ?? '(unbekannt)'
    try {
      const source = await resolveSourceItem(provider, target.sourceId, target.quellPfad)
      name = source.name
      const ergebnis = await start(source)
      const { jobId, ...rest } = typeof ergebnis === 'string' ? { jobId: ergebnis } : ergebnis
      zeilen.push({ quelle: name, jobId, ...rest })
    } catch (error) {
      zeilen.push({ quelle: name, fehler: error instanceof Error ? error.message : String(error) })
    }
  }
  return {
    zeilen,
    gestartet: zeilen.filter((row) => row.jobId).length,
    gescheitert: zeilen.filter((row) => row.fehler).length,
  }
}
