/**
 * @fileoverview „Seite pruefen“ (Welle BR4): Befunde einer Website-Seite VOR dem
 * Veroeffentlichen, mit denselben Funktionen wie die Bruecke.
 *
 * @description
 * - Quelle lesen und mit `pruefeMarkdownDokument` pruefen (wie `dokument_publizieren`).
 * - Bilder der Seite gegen den Blob abgleichen (`bild_veroeffentlichen`-Konvention).
 * - Ist die Seite schon publiziert, kommt der Bericht von `pruefeWebsiteSeiten`
 *   (= `seite_pruefen`) dazu.
 * Liest nur. Rechte prueft die Route, nicht diese Datei.
 *
 * @module website-seite
 */

import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { pruefeMarkdownDokument } from '@/lib/mcp/website-pruefung'
import { istMarkdownQuelle } from '@/lib/mcp/transformation-markdown'
import { resolveSourceItem, type ResolvedSource } from '@/lib/mcp/tools-erschliessen-shared'
import { resolveFolderIdByPath, FolderPathNotFoundError } from '@/lib/mcp/resolve-folder'
import { BILDER_ORDNER_VORGABE } from '@/lib/mcp/website-bilder-veroeffentlichen'
import { pruefeWebsiteSeiten, type SeitenBerichtAntwort } from '@/lib/mcp/website-seite-pruefen'
import { listeWebsiteBilder, websiteBildUrl, websiteBildZiel } from '@/lib/services/website-image-blob'
import { fremdeSehen, type FremdeSehen } from '@/lib/website/link-sicht-befunde'
import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { blobBildNamen, bilderStand, type SeitenBild } from './seite-bilder'

export interface SeitenPruefung {
  quelle: string
  sourceId: string
  detailViewType: string | null
  /** Harte Fehler: so wird nicht publiziert. */
  fehler: string[]
  /** Warnungen: Publizieren nur mit `trotzWarnungen`. */
  warnungen: string[]
  bilder: SeitenBild[]
  /** Bericht der schon publizierten Fassung (`seite_pruefen`), sonst `null`. */
  publiziert: { seite: SeitenBerichtAntwort['seiten'][number]; veroeffentlichung: SeitenBerichtAntwort['veroeffentlichung'] } | null
  /** Was Fremde sehen werden (`null`: keine Website-Seite oder Marker nicht lesbar). */
  fremde: FremdeSehen | null
  /** Keine Fehler, kein Bild fehlt ganz — Warnungen koennen bleiben. */
  veroeffentlichbar: boolean
}

/** Namen der Dateien in `web/images/`; fehlt der Ordner, ist die Menge leer (der Aufrufer nennt es). */
async function namenInStorage(provider: StorageProvider): Promise<{ namen: Set<string>; ordnerFehlt: boolean }> {
  try {
    const ordnerId = await resolveFolderIdByPath(provider, BILDER_ORDNER_VORGABE)
    const items = await provider.listItemsById(ordnerId)
    return { namen: new Set(items.filter((i) => i.type === 'file').map((i) => i.metadata.name)), ordnerFehlt: false }
  } catch (error) {
    if (error instanceof FolderPathNotFoundError) return { namen: new Set(), ordnerFehlt: true }
    throw error
  }
}

export async function ladeSeite(provider: StorageProvider, sourceId: string): Promise<{ source: ResolvedSource; markdown: string }> {
  const source = await resolveSourceItem(provider, sourceId)
  if (!istMarkdownQuelle(source.name)) throw new Error(`"${source.name}" ist keine Markdown-Datei — eine Website-Seite ist eine .md-Datei`)
  const { blob } = await provider.getBinary(source.itemId)
  return { source, markdown: await blob.text() }
}

export async function pruefeSeite(args: { library: Library; provider: StorageProvider; sourceId: string }): Promise<SeitenPruefung> {
  const { library, provider, sourceId } = args
  const { source, markdown } = await ladeSeite(provider, sourceId)
  const pruefung = pruefeMarkdownDokument(markdown)
  const fehler = [...pruefung.fehler]
  if (pruefung.detailViewType !== 'website') {
    fehler.push('Das ist keine Website-Seite (detailViewType: website fehlt im Frontmatter)')
  }

  const ziel = websiteBildZiel(library.id)
  const namen = blobBildNamen(markdown, pruefung.meta['hero_image'], websiteBildUrl(ziel, ''))
  const imBlob = new Set((await listeWebsiteBilder(ziel)).map((b) => b.dateiname))
  const fehlen = namen.filter((n) => !imBlob.has(n))
  const storage = fehlen.length > 0 ? await namenInStorage(provider) : { namen: new Set<string>(), ordnerFehlt: false }
  const bilder = bilderStand(namen, imBlob, storage.namen)
  for (const b of bilder) {
    if (b.stand === 'fehlt-im-blob' && !b.imStorage) {
      fehler.push(
        storage.ordnerFehlt
          ? `Bild "${b.name}" ist nicht veroeffentlicht und der Ordner ${BILDER_ORDNER_VORGABE}/ fehlt — das Bild dort ablegen`
          : `Bild "${b.name}" ist nicht veroeffentlicht und liegt nicht in ${BILDER_ORDNER_VORGABE}/ — das Bild dort ablegen`,
      )
    }
  }

  const bericht = await pruefeWebsiteSeiten({ library, fileId: source.itemId })
  const seite = bericht.seiten.find((s) => s.fileId === source.itemId)
  const fremde = pruefung.detailViewType === 'website'
    ? fremdeSehen({ ...pruefung.meta, markdown: parseFrontmatter(markdown).body }, library.config?.publicPublishing?.isPublic !== true)
    : null
  return {
    quelle: source.name, sourceId: source.itemId, detailViewType: pruefung.detailViewType,
    fehler, warnungen: pruefung.warnungen, bilder,
    publiziert: seite ? { seite, veroeffentlichung: bericht.veroeffentlichung } : null,
    fremde,
    veroeffentlichbar: fehler.length === 0,
  }
}
