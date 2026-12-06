/**
 * @fileoverview Shadow-Twin Config Helpers
 *
 * @description
 * Liefert die wirksamen Shadow-Twin-Flags pro Library.
 * MongoDB ist der Arbeits-Store der Instanz. `primaryStore: 'filesystem'`
 * existiert ausschliesslich als interner Inbox-Kontrakt (ADR-0004 II) —
 * das gleichnamige Config-Feld der Library wird NICHT mehr gelesen.
 *
 * ADR 0015 (Die Datei ist die Wahrheit): Twins liegen IMMER auch als Datei im
 * Library-Ordner. `persistToFilesystem` ist deshalb fuer jede Library `true`;
 * das gleichnamige Config-Feld schaltet nichts mehr. Ein gespeichertes `false`
 * bedeutet nur noch: Der Bestand dieser Library ist noch nicht ins Verzeichnis
 * geschrieben (`twinBestandExportOffen`, `src/lib/library/twin-bestand-export.ts`).
 */

import type { Library } from '@/types/library'

export type ShadowTwinPrimaryStore = 'filesystem' | 'mongo'

export interface ShadowTwinConfigDefaults {
  primaryStore: ShadowTwinPrimaryStore
  persistToFilesystem: boolean
  cleanupFilesystemOnMigrate: boolean
  allowFilesystemFallback: boolean
}

/**
 * Liefert die effektive Shadow-Twin-Konfiguration fuer eine Library.
 *
 * Ohne Library (Inbox-/Quarantaene-Scope, ADR-0004 II) gibt es keinen
 * Mongo-Shadow-Twin: Es gilt immer der Provider-Schreibpfad. Dieser Fall
 * ist hier explizit, damit der Mongo-Default fuer echte Libraries die
 * Inbox-Jobs nicht umleitet.
 */
export function getShadowTwinConfig(library: Library | null | undefined): ShadowTwinConfigDefaults {
  if (!library) {
    return {
      primaryStore: 'filesystem',
      persistToFilesystem: true,
      cleanupFilesystemOnMigrate: false,
      allowFilesystemFallback: true,
    }
  }

  const cfg = library.config?.shadowTwin

  return {
    primaryStore: 'mongo',
    // Pflicht seit ADR 0015 — das Config-Feld wird hier NICHT gelesen.
    persistToFilesystem: true,
    cleanupFilesystemOnMigrate: cfg?.cleanupFilesystemOnMigrate ?? false,
    allowFilesystemFallback: cfg?.allowFilesystemFallback ?? true,
  }
}

/**
 * Traegt die Library noch den alten Schalter `persistToFilesystem: false`?
 * Dann wurden ihre Twins bisher nur in der Datenbank gefuehrt, und der Bestand
 * muss einmal ins Verzeichnis geschrieben werden (Sync-Engine, Preset
 * `export`). Neue Twins landen seit ADR 0015 ohnehin im Ordner. Der Abschluss
 * des Exports setzt das Feld auf `true` (`schliesseTwinBestandAb`).
 */
export function twinBestandExportOffen(library: Pick<Library, 'config'> | null | undefined): boolean {
  return library?.config?.shadowTwin?.persistToFilesystem === false
}
