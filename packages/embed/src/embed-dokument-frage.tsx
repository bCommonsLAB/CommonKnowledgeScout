'use client'

/**
 * „Frage dieses Dokument" im Embed (22.12.2026): die Fragebox am unteren Rand der
 * Detailansicht, anonym wie die Story. Ohne Modell (laedt noch oder keines gelistet;
 * das meldet `useOeffentlichesModell`) gibt es keine Box.
 */

import type { InstanceApi } from '@ks/api-client'
import { AIGeneratedNotice, type ExplorerLibraryPayload } from '@ks/module-explorer/react'
import { DokumentFrage, type Perspektive } from '@ks/module-story/react'
import { HINWEIS_PFAD, InstanzLink } from './embed-story'

export interface EmbedDokumentFrageProps {
  library: ExplorerLibraryPayload
  fileId: string
  instanz: InstanceApi
  perspektive: Perspektive | null
}

export function EmbedDokumentFrage({ library, fileId, instanz, perspektive }: EmbedDokumentFrageProps) {
  if (perspektive === null || perspektive.llmModel === '') return null
  return (
    <DokumentFrage
      libraryId={library.id}
      fileId={fileId}
      instanz={instanz}
      isSignedIn={false}
      perspektive={perspektive}
      maxZeichen={library.chat?.maxChars}
      maxZeichenHinweis={library.chat?.maxCharsWarningMessage}
      fuss={() => <AIGeneratedNotice compact variant="dokument" className="mt-3" hinweisHref={instanz.url(HINWEIS_PFAD)} Link={InstanzLink} />}
    />
  )
}
