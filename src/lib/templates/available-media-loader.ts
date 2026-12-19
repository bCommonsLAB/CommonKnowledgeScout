/**
 * @fileoverview Available-Media-Loader
 *
 * Server-side Helper, der die Liste tatsaechlich verfuegbarer Medien
 * fuer eine Quelldatei zusammenstellt. Die Liste wird verwendet von:
 *
 * 1. Validator (`media-existence-validator`) — prueft LLM-Output
 * 2. CONTEXT-Block fuer den LLM (in `phase-template.ts`)
 *
 * Drei Orte zaehlen, dieselben, in denen der Ingest ein genanntes Bild sucht
 * (`findShadowTwinImageFromAnchorContext`: Twin-Ordner, dann Nachbar der Quelle):
 *
 * - **Nachbarn der Quelle**: Dateien im Ordner der Quelldatei (z. B. Bilder
 *   neben einem Markdown-Artikel)
 * - **Twin-Ordner** (`_<Quelle>/`), wenn es einen gibt: z. B. Seitenbilder
 *   einer PDF im Dateisystem-Modus, die nicht als Fragment registriert sind
 * - **Bild- und PDF-Fragmente** des Twins in MongoDB
 *
 * Befund 19.12.2026: Der Aufrufer gab bisher nur EINEN Ordner, und zwar den
 * Twin-Ordner, sobald es einen gab. Bilder neben der Quelle fehlten dann, und
 * der Validator setzte ein richtiges `coverImageUrl` auf null.
 *
 * @see src/lib/templates/media-existence-validator.ts
 * @see docs/refactor/cover-image-deterministic-flow/
 */

import { getMediaKind, type MediaKind } from '@/lib/media-types'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'
import type { AvailableMediaEntry } from '@/lib/templates/media-existence-validator'
import { getShadowTwinBinaryFragments } from '@/lib/repositories/shadow-twin-repo'

/** MediaKinds, die als zuordnungsfaehige Medien gelten (parallel zu sibling-files API) */
const ASSIGNABLE_MEDIA_KINDS = new Set<MediaKind>(['image', 'pdf', 'link'])

/** Hard limit, um Token-Budget des LLM-CONTEXT nicht zu sprengen */
export const AVAILABLE_MEDIA_LIMIT = 50

export interface LoadAvailableMediaArgs {
  /** Storage-Provider (vom Aufrufer bereits initialisiert) */
  provider: StorageProvider
  /**
   * Optional: Library-Id. Wenn gesetzt, zaehlen auch die Bild-Fragmente des
   * Twins der Quelle (z. B. Medien einer Sammeldatei) als verfuegbar.
   */
  libraryId?: string
  /** ID der Quelldatei (z.B. der pctest.md) */
  sourceItemId: string
  /**
   * Optional: ID des Ordners der QUELLE. Wenn nicht uebergeben, wird sie aus
   * dem Source-Item geladen (zusaetzlicher Provider-Call).
   */
  parentId?: string
  /**
   * Optional: ID des Twin-Ordners der Quelle. Seine Dateien zaehlen zusaetzlich.
   * Gleich `parentId` oder leer: kein zweites Listing.
   */
  twinFolderId?: string
}

export interface LoadAvailableMediaResult {
  /** Liste verfuegbarer Medien (max. AVAILABLE_MEDIA_LIMIT Eintraege) */
  entries: AvailableMediaEntry[]
  /** True, wenn die Liste durch Limit gekuerzt wurde */
  truncated: boolean
  /** Gesamtzahl vor Kuerzung (nur fuer Diagnose) */
  totalBeforeLimit: number
}

/** Dateien eines Ordners, die als Medium zuordenbar sind (ohne die Quelle selbst, ohne Ordner). */
function zuordenbareDateien(items: StorageItem[], sourceItemId: string): StorageItem[] {
  return items.filter((item) => {
    if (item.id === sourceItemId) return false
    if (item.type === 'folder') return false
    return ASSIGNABLE_MEDIA_KINDS.has(getMediaKind(item))
  })
}

/**
 * Laedt die Liste verfuegbarer Medien fuer eine Quelldatei.
 *
 * Fehlerstrategie: Wirft bei Storage-Fehlern. KEIN stiller Fallback auf
 * leere Liste — sonst wuerde der nachgelagerte Validator alles rejecten.
 *
 * @throws Error wenn Quelldatei oder Verzeichnis-Listing fehlschlaegt
 */
export async function loadAvailableMediaForSource(
  args: LoadAvailableMediaArgs,
): Promise<LoadAvailableMediaResult> {
  const { provider, sourceItemId } = args
  let parentId = args.parentId

  // Parent-ID ermitteln, wenn nicht uebergeben
  if (!parentId) {
    const sourceItem = await provider.getItemById(sourceItemId)
    if (!sourceItem) {
      throw new Error(
        `Quelldatei nicht gefunden (sourceItemId=${sourceItemId}) — availableMedia kann nicht aufgebaut werden`,
      )
    }
    parentId = sourceItem.parentId
  }

  const allEntries: AvailableMediaEntry[] = []
  const bekannt = new Set<string>()
  const aufnehmen = (eintrag: AvailableMediaEntry) => {
    if (bekannt.has(eintrag.name)) return
    allEntries.push(eintrag)
    bekannt.add(eintrag.name)
  }

  // 1. Nachbarn der Quelle
  for (const item of zuordenbareDateien(await provider.listItemsById(parentId), sourceItemId)) {
    aufnehmen({ name: item.metadata.name, mimeType: item.metadata.mimeType ?? 'application/octet-stream', source: 'sibling' })
  }

  // 2. Twin-Ordner (z. B. Seitenbilder einer PDF im Dateisystem-Modus)
  if (args.twinFolderId && args.twinFolderId !== parentId) {
    for (const item of zuordenbareDateien(await provider.listItemsById(args.twinFolderId), sourceItemId)) {
      aufnehmen({ name: item.metadata.name, mimeType: item.metadata.mimeType ?? 'application/octet-stream', source: 'twin_folder' })
    }
  }

  // 3. Bild- und PDF-Fragmente des Twins (Original-Variante)
  if (args.libraryId) {
    const fragments = (await getShadowTwinBinaryFragments(args.libraryId, sourceItemId)) ?? []
    for (const frag of fragments) {
      if (!frag.name || frag.variant === 'thumbnail') continue
      const istBild = frag.kind === 'image' || (frag.mimeType ?? '').startsWith('image/')
      // PDF-Fragmente (Anhaenge einer Sammeldatei) stehen ebenfalls in der Liste, damit
      // die Vorlage `attachments_url` aus den Dateinamen fuellen kann.
      const istPdf = frag.kind === 'pdf' || (frag.mimeType ?? '') === 'application/pdf'
      if (!istBild && !istPdf) continue
      aufnehmen({ name: frag.name, mimeType: frag.mimeType ?? (istPdf ? 'application/pdf' : 'image/jpeg'), source: 'fragment' })
    }
  }

  const totalBeforeLimit = allEntries.length
  const entries = allEntries.slice(0, AVAILABLE_MEDIA_LIMIT)
  const truncated = totalBeforeLimit > AVAILABLE_MEDIA_LIMIT

  return { entries, truncated, totalBeforeLimit }
}
