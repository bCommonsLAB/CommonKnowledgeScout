/**
 * @fileoverview Rechtepruefung der lokalen Medienablage (Welle O2).
 *
 * Wer eine Datei ueber `GET /api/media/{library}/...` lesen darf, entscheidet
 * dieselbe Pruefung wie bei den Lese-Routen der Galerie (`doc-meta`,
 * `speaker-images`): `loadLibraryChatContext` liefert einen Kontext nur fuer
 * Owner, Co-Creator, Mitglieder mit Zugang und — ohne Anmeldung — fuer
 * oeffentliche Libraries. Eine Library ohne Zugang erscheint als "nicht
 * gefunden", damit ihr Bestehen nicht verraten wird.
 *
 * Der Inbox-Bereich (`{library}/inbox/{username}/...`, ADR 0004) ist auch bei
 * oeffentlichen Libraries nicht oeffentlich: lesen duerfen Owner/Co-Creator
 * und die Person, deren Wartekorb es ist.
 *
 * @module media
 */

import 'server-only'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { isCoCreatorOrOwner } from '@/lib/repositories/library-members-repo'
import { inboxUsernameFromEmail } from '@/lib/storage/inbox/inbox-provider-entry'

export interface MediaAccessResult {
  allowed: boolean
  /** HTTP-Status bei Ablehnung: 401 ohne Anmeldung, sonst 404. */
  status?: 401 | 404
}

/**
 * @param segments geprueften Segmente des Ablage-Pfads; das erste ist die Library-ID
 *   (so, wie die Aufrufer sie in den Pfad schreiben — bei UUIDs identisch mit der ID)
 * @param userEmail E-Mail der angemeldeten Person oder '' ohne Anmeldung
 */
export async function checkMediaAccess(segments: string[], userEmail: string): Promise<MediaAccessResult> {
  const [libraryId, bereich, inboxUser] = segments
  if (!libraryId || segments.length < 2) return { allowed: false, status: 404 }
  const denied: MediaAccessResult = { allowed: false, status: userEmail ? 404 : 401 }

  const ctx = await loadLibraryChatContext(userEmail, libraryId)
  if (!ctx) return denied

  if (bereich === 'inbox') {
    if (!userEmail) return denied
    if (inboxUser && inboxUser === inboxUsernameFromEmail(userEmail)) return { allowed: true }
    return (await isCoCreatorOrOwner(ctx.library.id, userEmail)) ? { allowed: true } : denied
  }
  return { allowed: true }
}
