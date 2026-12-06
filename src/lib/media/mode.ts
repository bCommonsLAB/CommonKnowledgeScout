/**
 * @fileoverview Modus der Medienablage (Welle O2, ADR 0013)
 *
 * Der Modus kommt aus `KS_MEDIA_MODE` und muss AUSDRUECKLICH gesetzt sein:
 * - `azure`: Bilder, PDFs und Inbox-Dateien liegen in Azure Blob (Server,
 *   heutige Desktop-App). Adressen sind oeffentliche Blob-URLs.
 * - `lokal`: alles liegt in einem Ordner auf dem Geraet (`KS_MEDIA_DIR`) und
 *   wird ueber `/api/media/...` ausgeliefert (Desktop offline, ab Welle O3).
 *
 * Fehlt der Wert oder ist er unbekannt, wirft `getMediaMode()` — kein stiller
 * Rueckfall auf `azure` (docs/contracts/no-silent-fallbacks.md). Vorbild ist
 * `src/lib/auth/mode.ts` (Welle O1).
 *
 * @see docs/plans/geplant/offline-desktop.plan.md (Abschnitt 6, O2)
 */

import * as path from 'path'

/** Name der Umgebungsvariable, die den Modus festlegt */
export const MEDIA_MODE_ENV = 'KS_MEDIA_MODE'

/** Name der Umgebungsvariable mit dem Ordner der lokalen Ablage */
export const MEDIA_DIR_ENV = 'KS_MEDIA_DIR'

/** Erlaubte Modi der Medienablage */
export type MediaMode = 'azure' | 'lokal'

const MEDIA_MODES: ReadonlySet<string> = new Set<MediaMode>(['azure', 'lokal'])

function isMediaMode(value: string): value is MediaMode {
  return MEDIA_MODES.has(value)
}

/**
 * Prueft einen Rohwert und liefert den Modus. Wirft bei fehlendem oder
 * unbekanntem Wert, mit einem Hinweis, was zu setzen ist.
 */
export function parseMediaMode(raw: string | undefined): MediaMode {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (value === '') {
    throw new Error(
      `${MEDIA_MODE_ENV} ist nicht gesetzt. Erlaubt sind "azure" (Server, Azure Blob) ` +
        `und "lokal" (Ordner auf dem Geraet, ${MEDIA_DIR_ENV}). Fuer den Server: ${MEDIA_MODE_ENV}=azure.`
    )
  }
  if (!isMediaMode(value)) {
    throw new Error(`${MEDIA_MODE_ENV}="${value}" ist unbekannt. Erlaubt sind "azure" und "lokal".`)
  }
  return value
}

/** Modus dieser Installation, bei jedem Aufruf frisch aus der Umgebung gelesen. Nur Server. */
export function getMediaMode(): MediaMode {
  return parseMediaMode(process.env.KS_MEDIA_MODE)
}

/**
 * Ordner der lokalen Ablage. Pflicht im Modus `lokal`; muss ein absoluter Pfad
 * sein, damit die Ablage nicht vom Arbeitsverzeichnis des Prozesses abhaengt.
 */
export function parseMediaDir(raw: string | undefined): string {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (value === '') {
    throw new Error(
      `${MEDIA_DIR_ENV} ist nicht gesetzt. Im Modus ${MEDIA_MODE_ENV}=lokal braucht die ` +
        `Medienablage einen Ordner (absoluter Pfad).`
    )
  }
  if (!path.isAbsolute(value)) {
    throw new Error(`${MEDIA_DIR_ENV}="${value}" ist kein absoluter Pfad.`)
  }
  return path.resolve(value)
}

/** Ordner der lokalen Ablage aus der Umgebung. Nur Server. */
export function getMediaDir(): string {
  return parseMediaDir(process.env.KS_MEDIA_DIR)
}
