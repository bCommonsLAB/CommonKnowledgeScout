/**
 * Ziel einer Zugriffsanfrage (Selbstbedienung): welche Library darf ueber
 * `access-check` und `access-request` angefragt werden?
 *
 * Zwei Faelle, sonst keiner:
 * - `oeffentlich`: oeffentliche Library mit Anmeldepflicht (`requiresAuth`) —
 *   der Ablauf, den es schon vor BR8 gab.
 * - `link`: Wir-Raum, dessen Website ueber den Link sichtbar ist (Welle BR8,
 *   Owner-Entscheid 22.12.2026, Punkt 6). Wer die Seiten sieht und angemeldet
 *   ist, kann darueber Teilnahme anfragen — derselbe Ablauf, keine neue Route.
 *
 * Wie die Link-Sicht selbst nur auf der Hauptplattform (`link-sicht-host.ts`).
 * Eine nicht oeffentliche Library OHNE wirksamen Link-Schalter ist kein Ziel:
 * die Antwort darf dann nicht einmal verraten, dass es sie gibt.
 */

import type { Library } from '@/types/library'
import { LibraryService } from '@/lib/services/library-service'
import { websiteUeberLinkSichtbar } from '@/lib/website/link-sicht'
import { pruefeLinkSichtHost } from '@/lib/website/link-sicht-host'

export type AnfrageZielArt = 'oeffentlich' | 'link'

export interface AnfrageZiel {
  library: Library
  art: AnfrageZielArt
  /** Muss angefragt werden? Oeffentlich nur mit `requiresAuth`; ueber den Link immer. */
  anfrageNoetig: boolean
  /**
   * Darf angefragt werden? Auch bei oeffentlicher Library mit Website: Dort
   * koennen Abschnitte den Teilnehmenden vorbehalten sein (Tuerschild, 25.12.2026).
   */
  anfrageMoeglich: boolean
}

export async function ladeAnfrageZiel(libraryId: string, host: string | null): Promise<AnfrageZiel | null> {
  const service = LibraryService.getInstance()
  const oeffentlich = await service.getPublicLibraryById(libraryId)
  if (oeffentlich) {
    const pub = oeffentlich.config?.publicPublishing
    const anfrageNoetig = pub?.requiresAuth === true
    return { library: oeffentlich, art: 'oeffentlich', anfrageNoetig, anfrageMoeglich: anfrageNoetig || pub?.siteEnabled === true }
  }
  const library = await service.getLibraryById(libraryId)
  if (
    library &&
    websiteUeberLinkSichtbar(library.config?.publicPublishing) &&
    pruefeLinkSichtHost(host, 'zugriffsanfrage', libraryId)
  ) {
    return { library, art: 'link', anfrageNoetig: true, anfrageMoeglich: true }
  }
  return null
}
