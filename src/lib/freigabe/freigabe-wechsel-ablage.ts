/**
 * Wechsel öffentlich → intern (E16, Welle F4): die Medienablage der Datei.
 *
 * Alles, was der Ingest und die Extraktion zu einer Quelle ablegen, liegt
 * unter `{library}/{books|sessions}/{quelle}/` (Bilder mit Hash-Namen, Cover,
 * Original-PDF, Anhaenge). Beim Wechsel auf „intern" wird das geloescht —
 * ausser den einzeln freigegebenen Bildern (`freigegebene_bilder`). Deren Pfad
 * ist inhaltsadressiert (`{hash}.{endung}`): KnowledgeScout liest das Bild aus
 * dem Twin-Ordner, rechnet den Hash und behaelt genau diesen Pfad; derselbe
 * Pfad entsteht beim naechsten Ingest wieder, die Adresse bleibt also stabil.
 *
 * Erst planen (auflisten, ohne zu loeschen), dann die Twins und die
 * Lesersicht von den toten Adressen befreien, zuletzt loeschen
 * (`freigabe-wechsel-ablauf.ts`). Was nicht geht, steht im Ergebnis — nie still.
 */

import 'server-only'
import type { MediaStore } from '@/lib/media/media-store'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'
import { calculateImageHash, sanitizeLibraryId } from '@/lib/services/azure-storage-service'
import { findShadowTwinImageFromAnchorContext } from '@/lib/storage/shadow-twin'

/** Bereiche der Medienablage, in denen Dateien einer Quelle liegen. */
export const BEREICHE_DER_QUELLE = ['books', 'sessions'] as const

/** Ordner (Prefixe) einer Quelle in der Medienablage, je Bereich. */
export function ordnerDerQuelle(libraryId: string, sourceId: string): string[] {
  const lib = sanitizeLibraryId(libraryId)
  const quelle = sanitizeLibraryId(sourceId)
  if (!lib || !quelle) throw new Error(`Ordner der Quelle nicht bestimmbar (library=${libraryId}, quelle=${sourceId}).`)
  return BEREICHE_DER_QUELLE.map((bereich) => `${lib}/${bereich}/${quelle}/`)
}

/** Ein geplantes Loeschen: Pfad in der Ablage und die Adresse, unter der Leser sie bekommen. */
export interface AblageDatei {
  pfad: string
  adresse: string
}

export interface LoeschPlan {
  loeschen: AblageDatei[]
  /** Pfade, die bleiben (einzeln freigegebene Bilder). */
  behalten: string[]
}

/** Listet die Dateien der Quelle und teilt sie in „loeschen" und „behalten". Loescht nichts. */
export async function planeLoeschen(args: {
  store: MediaStore
  libraryId: string
  sourceId: string
  behaltenPfade: ReadonlySet<string>
}): Promise<LoeschPlan> {
  const plan: LoeschPlan = { loeschen: [], behalten: [] }
  for (const ordner of ordnerDerQuelle(args.libraryId, args.sourceId)) {
    for await (const eintrag of args.store.listFlat(ordner)) {
      if (args.behaltenPfade.has(eintrag.name)) plan.behalten.push(eintrag.name)
      else plan.loeschen.push({ pfad: eintrag.name, adresse: args.store.getBlobUrl(eintrag.name) })
    }
  }
  return plan
}

/** Loescht die geplanten Dateien einzeln; jede, die scheitert, steht mit Grund im Ergebnis. */
export async function loescheNachPlan(
  store: MediaStore,
  plan: LoeschPlan,
): Promise<{ geloescht: number; fehler: Array<{ pfad: string; grund: string }> }> {
  let geloescht = 0
  const fehler: Array<{ pfad: string; grund: string }> = []
  for (const { pfad } of plan.loeschen) {
    try {
      await store.deleteBlob(pfad)
      geloescht++
    } catch (err) {
      fehler.push({ pfad, grund: err instanceof Error ? err.message : String(err) })
    }
  }
  return { geloescht, fehler }
}

/**
 * Pfade der einzeln freigegebenen Bilder in der Ablage (beide Bereiche).
 * Ein freigegebenes Bild, das nicht im Twin-Ordner liegt, steht in `fehler`;
 * sein frueherer Pfad ist dann nicht bestimmbar und wird mit geloescht.
 */
export async function pfadeFreigegebenerBilder(args: {
  namen: ReadonlySet<string>
  provider: StorageProvider
  quelle: StorageItem
  shadowTwinFolderId?: string
  libraryId: string
  sourceId: string
}): Promise<{ pfade: Set<string>; fehler: Array<{ name: string; grund: string }> }> {
  const pfade = new Set<string>()
  const fehler: Array<{ name: string; grund: string }> = []
  const ordner = ordnerDerQuelle(args.libraryId, args.sourceId)
  for (const name of args.namen) {
    const endung = (name.split('.').pop() || '').toLowerCase()
    if (!endung || endung === name.toLowerCase()) {
      fehler.push({ name, grund: 'Dateiname ohne Endung' })
      continue
    }
    const item = await findShadowTwinImageFromAnchorContext(args.quelle, name, args.provider, args.shadowTwinFolderId)
    if (!item) {
      fehler.push({ name, grund: 'nicht im Twin-Ordner gefunden' })
      continue
    }
    const { blob } = await args.provider.getBinary(item.id)
    const hash = calculateImageHash(Buffer.from(await blob.arrayBuffer()))
    for (const prefix of ordner) pfade.add(`${prefix}${hash}.${endung}`)
  }
  return { pfade, fehler }
}
