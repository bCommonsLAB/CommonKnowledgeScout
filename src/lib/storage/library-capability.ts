/**
 * @fileoverview Library-Capability-Helper
 *
 * Zentrale Helper, die abstrakte Faehigkeiten einer Library ableiten,
 * damit UI/Hooks **nicht** direkt `library.type === '...'` oder
 * `library.config.shadowTwin.primaryStore` lesen muessen.
 *
 * Hintergrund: Welle 1 / Schritt 4 — siehe `.cursor/rules/storage-contracts.mdc`
 * §5 und [`docs/refactor/storage/04-altlast-pass.md`](../../../docs/refactor/storage/04-altlast-pass.md).
 *
 * @module storage
 */

import type { ClientLibrary, Library } from '@/types/library'
import { getShadowTwinConfig, twinBestandExportOffen } from '@/lib/shadow-twin/shadow-twin-config'

/**
 * Library-Shape, das fuer Capability-Helper ausreichend ist.
 *
 * Wir akzeptieren bewusst beide Library-Shapes (Server-`Library` und
 * Client-`ClientLibrary`), weil die Helper sowohl in API-Routes als auch
 * in UI-Komponenten verwendet werden duerfen. Storage-Backend-Details
 * werden nicht durchgereicht — die Helper liefern nur ein boolean.
 */
export type LibraryLike = Pick<ClientLibrary, 'config'> & { config?: ClientLibrary['config'] | null }

/**
 * Liefert `true`, wenn die Shadow-Twin-Dateien dieser Library im Ordner
 * liegen. Seit ADR 0015 ist das die Regel (`persistToFilesystem` ist Pflicht).
 * `false` gibt es nur noch fuer Bestand mit dem alten Schalter
 * `persistToFilesystem: false`, dessen Twins noch nicht ins Verzeichnis
 * geschrieben sind (`twinBestandExportOffen`) — dort darf die UI keine Datei
 * im Ordner voraussetzen.
 *
 * Der Helper kapselt die Logik aus `file-preview.tsx:1134`. Aufrufer
 * muessen die Logik nicht mehr selbst inlinen.
 *
 * Diese Funktion ist Teil der **storage-agnostischen** API: Aufrufer
 * lernen nicht, **welcher** Provider verwendet wird, nur **dass** das
 * Filesystem mitspielt — z.B. um die Anzeige eines "Mongo-Transkript-Link"
 * zu unterdruecken, weil die Datei lokal liegt.
 */
export function isFilesystemBacked(library: Library | ClientLibrary | null | undefined): boolean {
  if (!library) return false
  // getShadowTwinConfig kennt beide Library-Shapes. Cast nach Library, weil
  // Server-Library strenger typisiert ist; Runtime-Felder sind identisch.
  if (twinBestandExportOffen(library as Library)) return false
  return getShadowTwinConfig(library as Library).persistToFilesystem
}
