/**
 * @fileoverview Bestand ohne Twin-Dateien ins Verzeichnis schreiben (ADR 0015, Stufe 1).
 *
 * @description
 * `persistToFilesystem` ist Pflicht. Libraries, die den Schalter frueher auf
 * `false` hatten, fuehren ihre bisherigen Twins nur in der Datenbank. Dieser
 * Bestand wird ueber die Sync-Engine mit dem Preset `export` ins Verzeichnis
 * geschrieben — dieselbe Engine wie „Ins Dateisystem exportieren" und
 * `twins_synchronisieren export`, keine zweite Implementierung.
 *
 * Der Abschluss ist eine Pruefung, kein Vermerk: Erst wenn ein frischer
 * check-Lauf ueber die GANZE Library keine offene Export-Operation und keinen
 * Fehler mehr zeigt, wird das gespeicherte `false` auf `true` gesetzt. Bis
 * dahin bleibt die Library als „Export offen" sichtbar.
 *
 * @module library/twin-bestand-export
 */

import { LibraryService } from '@/lib/services/library-service'
import { twinBestandExportOffen } from '@/lib/shadow-twin/shadow-twin-config'
import type { LibrarySyncReport } from '@/lib/shadow-twin/sync-engine/report-types'
import { runLibrarySync, type LibrarySyncScope } from '@/lib/shadow-twin/sync-engine/run-library-sync'
import { libraryDateiNachSpeichern } from './library-datei-nachziehen'

function summe(zaehler: LibrarySyncReport['selected']): number {
  return Object.values(zaehler).reduce((s: number, n) => s + (n ?? 0), 0)
}

export interface TwinBestandStand {
  /** Gespeicherter Alt-Schalter `persistToFilesystem: false`. */
  exportOffen: boolean
  quellen: number
  /** Export-Operationen, die noch auszufuehren waeren (Markdown und Bilder). */
  offeneOperationen: number
  fehler: number
  operationen: LibrarySyncReport['selected']
}

/** Frischer check-Lauf mit Preset `export` ueber die ganze Library. Schreibt nichts. */
export async function pruefeTwinBestand(args: { libraryId: string; userEmail: string }): Promise<TwinBestandStand> {
  const library = await LibraryService.getInstance().getLibrary(args.userEmail, args.libraryId)
  if (!library) throw new Error(`Library nicht gefunden: ${args.libraryId}`)
  // erzwingen: gespeicherte Zeilen tragen die Auswahl des Presets, mit dem sie entstanden sind.
  const report = await runLibrarySync({ ...args, mode: 'check', preset: 'export', erzwingen: true, maxSourceDetails: 0 })
  return {
    exportOffen: twinBestandExportOffen(library),
    quellen: report.totalSources,
    offeneOperationen: summe(report.selected),
    fehler: report.errors,
    operationen: report.selected,
  }
}

export type TwinBestandAbschluss =
  | { abgeschlossen: true; stand: TwinBestandStand; schalterGesetzt: boolean }
  | { abgeschlossen: false; stand: TwinBestandStand; grund: string }

/**
 * Prueft die ganze Library und setzt — nur bei sauberem Ergebnis — den
 * Alt-Schalter auf `true`. Kein Abschluss bei offenen Operationen oder Fehlern.
 */
export async function schliesseTwinBestandAb(args: { libraryId: string; userEmail: string }): Promise<TwinBestandAbschluss> {
  const stand = await pruefeTwinBestand(args)
  if (stand.fehler > 0 || stand.offeneOperationen > 0) {
    return {
      abgeschlossen: false, stand,
      grund: `${stand.offeneOperationen} Export-Operation(en) offen, ${stand.fehler} Quelle(n) mit Fehler — Export erneut fahren bzw. Fehler beheben`,
    }
  }
  if (!stand.exportOffen) return { abgeschlossen: true, stand, schalterGesetzt: false }
  const service = LibraryService.getInstance()
  const library = await service.getLibrary(args.userEmail, args.libraryId)
  if (!library) throw new Error(`Library nicht gefunden: ${args.libraryId}`)
  const ok = await service.updateLibrary(args.userEmail, {
    ...library,
    config: { ...library.config, shadowTwin: { ...library.config?.shadowTwin, persistToFilesystem: true } },
  })
  if (!ok) throw new Error('Library konnte nicht gespeichert werden')
  await libraryDateiNachSpeichern(args.userEmail, args.libraryId)
  return { abgeschlossen: true, stand: { ...stand, exportOffen: false }, schalterGesetzt: true }
}

export interface TwinBestandExport {
  ausgefuehrt: LibrarySyncReport['executed']
  fehlgeschlagen: LibrarySyncReport['failed']
  fehler: number
  quellen: number
  /** Nur bei einem Lauf ueber die ganze Library; ein Teilbaum schliesst nichts ab. */
  abschluss: TwinBestandAbschluss | null
}

/**
 * Schreibt Twins (Markdown und Bilder) aus der Datenbank ins Verzeichnis.
 * Mit `scope` nur ein Teilbaum (fuer Aufrufer mit Zeitlimit); ohne `scope`
 * die ganze Library, danach der Abschluss-Versuch.
 */
export async function exportiereTwinBestand(args: { libraryId: string; userEmail: string; scope?: LibrarySyncScope }): Promise<TwinBestandExport> {
  const ganzeLibrary = !args.scope || Object.keys(args.scope).length === 0
  const report = await runLibrarySync({
    libraryId: args.libraryId, userEmail: args.userEmail, mode: 'repair', preset: 'export',
    scope: args.scope ?? {}, maxSourceDetails: 0,
  })
  return {
    ausgefuehrt: report.executed, fehlgeschlagen: report.failed, fehler: report.errors, quellen: report.totalSources,
    abschluss: ganzeLibrary ? await schliesseTwinBestandAb({ libraryId: args.libraryId, userEmail: args.userEmail }) : null,
  }
}
