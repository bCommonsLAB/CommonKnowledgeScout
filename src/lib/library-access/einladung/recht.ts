/**
 * Wer darf wen einladen (Owner 26.12.2026)? Niemand vergibt mehr, als er selbst
 * hat: Co-Creators laden Co-Creators und Gaeste ein, die Moderation Gaeste,
 * Mitwirkende und Moderation ernennt nur der Owner. Rolle aendern und
 * Mitglieder entfernen bleibt beim Owner.
 */

import 'server-only'
import { canReadLibrary, isCoCreatorOrOwner, isLibraryOwner, isModeratorOrOwner } from '@/lib/repositories/library-members-repo'
import type { EinladeRolle, KreisRolle } from '@/types/library-einladung'
import { EinladungFehler } from './fehler'

export interface EinladeRecht {
  als: KreisRolle
  rollen: readonly EinladeRolle[]
}

const RECHTE: Readonly<Record<KreisRolle, readonly EinladeRolle[]>> = {
  owner: ['co-creator', 'reader', 'contributor', 'moderator'],
  'co-creator': ['co-creator', 'reader'],
  moderator: ['reader'],
}

export async function einladeRecht(libraryId: string, email: string): Promise<EinladeRecht | null> {
  const als: KreisRolle | null = (await isLibraryOwner(libraryId, email)) ? 'owner'
    : (await isCoCreatorOrOwner(libraryId, email)) ? 'co-creator'
    : (await isModeratorOrOwner(libraryId, email)) ? 'moderator'
    : null
  return als ? { als, rollen: RECHTE[als] } : null
}

/** Wirft 403 fuer alle, die nur lesen, und 404 fuer Fremde (die Library bleibt verborgen). */
export async function verlangeEinladeRecht(libraryId: string, email: string): Promise<EinladeRecht> {
  const recht = await einladeRecht(libraryId, email)
  if (recht) return recht
  if (await canReadLibrary(libraryId, email)) throw new EinladungFehler('Einladen dürfen Owner, Co-Creators und Moderation dieser Library.', 403)
  throw new EinladungFehler('Bibliothek nicht gefunden', 404)
}
