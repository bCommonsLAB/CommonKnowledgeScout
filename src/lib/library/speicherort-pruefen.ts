/**
 * @fileoverview Wer darf den Speicherort einer Library setzen? (Contract storage-contracts §11)
 *
 * @description
 * Auf einer Web-Instanz ist ein lokaler Pfad ein Ordner des Servers. Ihn waehlt
 * nur der Betreiber (`KS_ADMIN_EMAIL`), nie eine angemeldete Person. Die Pruefung
 * sitzt in `LibraryService.updateLibrary`, weil jeder Weg dort endet: Anlegen,
 * Aendern, Import und Bruecke. Eine bestehende lokale Library mit unveraendertem
 * Pfad bleibt les- und speicherbar. Auf dem Geraet (ein Nutzer) gilt nichts davon.
 *
 * Eine Speicher-Verbindung gehoert immer dem Konto, in dem die Library liegt.
 * Einzige Ausnahme ist die Gast-Library (ADR 0017): genau ihr Ordner bei ihrem Gastgeber.
 *
 * @module library
 */

import 'server-only'
import { adminStatus } from '@/lib/admin/ks-admin'
import { getAuthCapabilities } from '@/lib/auth/capabilities'
import { gastZugang } from '@/lib/gast-library/zugang'
import { SpeicherortFehler } from '@/lib/library-access/speicherort-fehler'
import { getStorageConnection } from '@/lib/repositories/storage-connections-repo'
import { grundGegenSpeichertyp } from '@/lib/storage/supported-types'
import type { Library } from '@/types/library'

/** Wirft `SpeicherortFehler`, wenn dieses Konto den neuen Speicherort nicht setzen darf. */
export async function pruefeSpeicherort(kontoEmail: string, neu: Library, alt: Library | undefined): Promise<void> {
  const typNeu = neu.type !== alt?.type
  const pfadNeu = neu.path !== alt?.path
  const verbindungNeu = neu.storageConnectionId !== undefined && neu.storageConnectionId !== alt?.storageConnectionId
  if (!typNeu && !pfadNeu && !verbindungNeu) return
  if (!getAuthCapabilities().multipleUsers) return

  if (typNeu) {
    const grund = grundGegenSpeichertyp(neu.type, true)
    if (grund) throw new SpeicherortFehler(grund, 400)
  }
  if (neu.type === 'local' && !adminStatus(kontoEmail).istAdmin) {
    throw new SpeicherortFehler(
      'Einen Ordner auf dem Server kann hier nur der Betreiber eintragen. Bitte eine Speicher-Verbindung (OneDrive oder Nextcloud) wählen.',
      403,
    )
  }
  if (!neu.storageConnectionId) return
  const gast = await gastZugang(neu, kontoEmail)
  if (gast.art === 'abgelehnt') throw new SpeicherortFehler(gast.grund, 403)
  if (verbindungNeu && gast.art === 'keiner') {
    const verbindung = await getStorageConnection(kontoEmail, neu.storageConnectionId)
    if (!verbindung) throw new SpeicherortFehler('Diese Speicher-Verbindung gehört nicht zu diesem Konto.', 403)
    if (verbindung.type !== neu.type) {
      throw new SpeicherortFehler(`Die Speicher-Verbindung ist vom Typ ${verbindung.type}, die Library vom Typ ${neu.type}.`, 400)
    }
  }
}
