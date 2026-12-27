/**
 * Loescht der Gast seine Library, endet auch der Vermerk. Die Dateien bleiben
 * beim Gastgeber liegen; er erfaehrt, wo. Die Library ist schon weg, wenn das
 * hier laeuft: Ein Fehler wird laut geloggt und haelt das Loeschen nicht auf.
 */

import 'server-only'
import { ladeGastVermerk, loescheGastVermerk } from '@/lib/repositories/gast-speicher-repo'
import type { Library } from '@/types/library'
import { merkeGastEreignis } from './meldungen'

export async function beendeGastBeimLoeschen(library: Library): Promise<void> {
  const libraryId = library.id
  try {
    const vermerk = await ladeGastVermerk(libraryId)
    if (!vermerk) return
    await merkeGastEreignis(vermerk, library.label, { was: 'geloescht' })
    await loescheGastVermerk(libraryId)
  } catch (error) {
    console.error('[gast-library] Vermerk der geloeschten Library nicht beendet:', { libraryId, fehler: error instanceof Error ? error.message : String(error) })
  }
}
