/**
 * @fileoverview „Anna hat Ben eingeladen“, „Ben ist dabei“ (Owner 26.12.2026):
 * Ereignisse an Personen im Aktions-Protokoll, neben denen an Stuecken.
 *
 * @module urheberschaft
 */

import 'server-only'
import { normalizeEmail } from '@/lib/auth/user-email'
import { protokolliereAktion } from '@/lib/repositories/aktions-protokoll-repo'
import type { EinladeRolle } from '@/types/library-einladung'

export interface PersonenEreignis {
  aktion: 'eingeladen' | 'beigetreten'
  /** Um wen es geht; nur auf dem Server. */
  email: string
  rolle: EinladeRolle
  /** Name zum Zeitpunkt der Einladung, falls das Konto (noch) keinen hat. */
  name?: string
}

/** Wirft nie: Die Einladung gilt, auch wenn das Protokoll ausfaellt (es loggt selbst laut). */
export async function meldePersonenEreignis(libraryId: string, akteur: string, ereignis: PersonenEreignis): Promise<void> {
  await protokolliereAktion({
    werkzeug: 'app', begruendung: 'Handlung in der Oberfläche', libraryId, akteur: normalizeEmail(akteur),
    kanal: 'app', status: 'ok', nurEreignis: true, personenEreignis: ereignis,
  })
}
