/**
 * Server-Kontext der Link-Sicht (Welle BR8): laedt eine nicht oeffentliche
 * Library NUR dann ohne Mitgliedschaft, wenn ihre Website ueber den Link
 * sichtbar ist (`websiteUeberLinkSichtbar`).
 *
 * Bewusst getrennt von `loadLibraryChatContext`: Dieser Kontext oeffnet die
 * Library nicht allgemein, sondern nur fuer die zwei Lese-Routen der
 * Website-Seiten (`docs?detailViewType=website`, `doc-meta` einer Website-Seite).
 * Chat, Suche, Facetten, Teppich, Belege und alle anderen Routen gehen weiter
 * ueber `loadLibraryChatContext` und bleiben fuer Fremde zu.
 *
 * Nur auf der Hauptplattform: unter einer gemappten Domain kein Link-Kontext
 * (Owner-Entscheid 22.12.2026, `link-sicht-host.ts`).
 */

import { LibraryService } from '@/lib/services/library-service'
import { normalizeChatConfig } from '@/lib/chat/config'
import type { LibraryChatContext } from '@/lib/chat/loader'
import { websiteUeberLinkSichtbar } from '@/lib/website/link-sicht'
import { pruefeLinkSichtHost } from '@/lib/website/link-sicht-host'

export async function ladeLinkWebsiteKontext(libraryId: string, host: string | null): Promise<LibraryChatContext | null> {
  const library = await LibraryService.getInstance().getLibraryById(libraryId)
  if (!library) return null
  if (!websiteUeberLinkSichtbar(library.config?.publicPublishing)) return null
  if (!pruefeLinkSichtHost(host, 'link-website-kontext', libraryId)) return null
  return { library, chat: normalizeChatConfig(library.config?.chat) }
}
