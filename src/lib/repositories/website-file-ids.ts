/**
 * Die `fileId`s aller erzeugten Webseiten einer Library (Meta-Dokumente mit
 * `detailViewType: website`). Reine Lese-Abfrage; der Typ steht am
 * Meta-Dokument oben oder in `docMetaJson` (wie `distinctViewTypes`).
 */

import 'server-only'
import type { Document } from 'mongodb'
import { f } from '@/lib/repositories/index-filter'
import { waehleIndex, type IndexOrt } from '@/lib/repositories/index-ort'

export const WEBSITE_VIEW_TYPE = 'website'

export async function findWebsiteFileIds(ort: IndexOrt): Promise<string[]> {
  const projection = { _id: 0, fileId: 1 }
  const rows = await waehleIndex<Document[]>(ort, {
    mongodb: (col) =>
      col
        .find<Document>(
          {
            kind: 'meta',
            libraryId: ort.libraryId,
            $or: [{ detailViewType: WEBSITE_VIEW_TYPE }, { 'docMetaJson.detailViewType': WEBSITE_VIEW_TYPE }],
          },
          { projection },
        )
        .toArray(),
    postgres: (ix) =>
      ix.finde(
        [f.gleich('kind', 'meta'), f.oder([f.gleich('detailViewType', WEBSITE_VIEW_TYPE)], [f.gleich('docMetaJson.detailViewType', WEBSITE_VIEW_TYPE)])],
        { projektion: projection },
      ),
  })
  const ids = new Set<string>()
  for (const row of rows) {
    const fileId: unknown = row.fileId
    if (typeof fileId === 'string' && fileId !== '') ids.add(fileId)
  }
  return [...ids]
}
