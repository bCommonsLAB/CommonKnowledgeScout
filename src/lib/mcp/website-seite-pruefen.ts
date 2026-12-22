/**
 * @fileoverview Seitenbericht einer Library (`seite_pruefen`, B5) als Dienst.
 *
 * @description
 * Der Kern von `seite_pruefen`, herausgeloest, damit die Bruecke und der Knopf
 * „Seite pruefen“ in der App (Welle BR4, ADR 0007) DIESELBE Funktion rufen.
 * Liest nur: publizierte website-Docs aus dem Index, nicht den Storage.
 *
 * @module mcp
 */

import { antwortArtenAus } from '@ks/contracts'
import { findDocs, getMetaByFileId } from '@/lib/repositories/vector-repo'
import { baueSeitenBericht, type SeitenBericht } from './website-seite'
import { originaleBefundeDerLibrary, originaleBefundeDerSeite } from '@/lib/originale/originale-befunde-seite'
import type { KopfFelder } from './website-kopf-befunde'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import { f, type IndexFilter } from '@/lib/repositories/index-filter'
import type { Library } from '@/types/library'
import { linkSichtWirkung, linkSichtText, type LinkSichtWirkung } from '@/lib/website/link-sicht'
import { linkSichtAusblendungen } from '@/lib/website/link-sicht-befunde'

/** Website-Docs sind wenige; mehr waere ein Zeichen fuer falsche Typen. */
const MAX_SEITEN = 50

export interface SeitenBerichtAntwort extends SeitenBericht {
  veroeffentlichung: {
    isPublic: boolean
    slug: string | null
    siteEnabled: boolean
    starCountsPublic: boolean
    adresse: string | null
    hinweis: string | null
  }
  originale: { befunde: string[] }
  /** BR8: Website ueber den Link; `ausblendungen` je Seite nur, wenn der Schalter wirkt. */
  linkSicht: { wirkung: LinkSichtWirkung; text: string; ausblendungen: Array<{ fileId: string; wo: string; was: string[] }> }
}

/** Haengt die Befunde zu Original und Anzeige an die Warnungen der Seiten (Welle Q2). */
function mitOriginaleBefunden(bericht: SeitenBericht, jeFileId: Map<string, string[]>): SeitenBericht {
  return { ...bericht, seiten: bericht.seiten.map((s) => ({ ...s, warnungen: [...s.warnungen, ...(jeFileId.get(s.fileId) ?? [])] })) }
}

export async function pruefeWebsiteSeiten(args: { library: Library; fileId?: string }): Promise<SeitenBerichtAntwort> {
  const { library, fileId } = args
  const ort = indexOrtFuer(library)
  const filter: IndexFilter = [f.oder([f.gleich('detailViewType', 'website')], [f.gleich('docMetaJson.detailViewType', 'website')])]
  if (fileId) filter.push(f.gleich('fileId', fileId))
  const { items } = await findDocs(ort, filter, { limit: MAX_SEITEN })

  const markdownJeFileId = new Map<string, string | undefined>()
  const bannerSortJeFileId = new Map<string, unknown>()
  const kopfJeFileId = new Map<string, KopfFelder>()
  const originaleJeFileId = new Map<string, string[]>()
  const linkWirkung = linkSichtWirkung(library.config?.publicPublishing)
  const ausblendungen: SeitenBerichtAntwort['linkSicht']['ausblendungen'] = []
  for (const doc of items) {
    if (!doc.fileId) continue
    const meta = await getMetaByFileId(ort, doc.fileId)
    const md = meta?.docMetaJson?.['markdown']
    markdownJeFileId.set(doc.fileId, typeof md === 'string' ? md : undefined)
    bannerSortJeFileId.set(doc.fileId, meta?.docMetaJson?.['banner_sort'])
    // Welle Q2: Befunde zu Original und Anzeige (process_only + copy, link ohne Adresse)
    originaleJeFileId.set(doc.fileId, originaleBefundeDerSeite({ libraryConfig: library.config, docMetaJson: meta?.docMetaJson, wo: doc.fileName ?? doc.fileId }))
    if (linkWirkung === 'wirksam') {
      const dm = meta?.docMetaJson
      const was = linkSichtAusblendungen({ markdown: typeof md === 'string' ? md : undefined, ctaUrls: [dm?.['cta_url'], dm?.['cta2_url']], bannerHidden: dm?.['banner_hidden'] === true })
      if (was.length > 0) ausblendungen.push({ fileId: doc.fileId, wo: doc.fileName ?? doc.fileId, was })
    }
    kopfJeFileId.set(doc.fileId, {
      heroTone: meta?.docMetaJson?.['hero_tone'],
      heroLayout: meta?.docMetaJson?.['hero_layout'],
      heroImage: meta?.docMetaJson?.['hero_image'],
    })
  }

  const pub = library.config?.publicPublishing
  const slug = pub?.slugName?.trim() || null
  const starCountsPublic = pub?.starCountsPublic === true
  const regelsaetze = Object.keys(library.config?.chat?.antwortregelnVarianten ?? {})
  const regelsaetzeMitBezeichnung = antwortArtenAus(library.config?.chat?.antwortregelnVarianten).map((a) => a.name)
  return {
    veroeffentlichung: {
      isPublic: pub?.isPublic === true,
      slug,
      siteEnabled: pub?.siteEnabled === true,
      // F3 (ADR 0012): Voraussetzung fuer banner_sort stars.
      starCountsPublic,
      adresse: slug ? `/explore/${slug}` : null,
      hinweis: pub?.siteEnabled
        ? null
        : 'siteEnabled ist aus — /explore/<slug> zeigt die Galerie, nicht die Website',
    },
    ...mitOriginaleBefunden(
      baueSeitenBericht(items, markdownJeFileId, { starCountsPublic, bannerSortJeFileId, kopfJeFileId, regelsaetze, regelsaetzeMitBezeichnung }),
      originaleJeFileId,
    ),
    originale: { befunde: originaleBefundeDerLibrary(library.config) },
    linkSicht: { wirkung: linkWirkung, text: linkSichtText(linkWirkung), ausblendungen },
  }
}
