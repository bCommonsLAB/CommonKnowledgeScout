/**
 * @fileoverview Library-Rechte der Fern-Route pruefen (Wellen H2, H3).
 *
 * Keine eigene Rechte-Logik: Die Stufen setzen sich aus den Pruefungen
 * zusammen, die die Web-Instanz schon hat.
 *
 * - Lesen (und Eigenes): `LibraryService.getLibrary` — eigene Library,
 *   Mitgliedschaft oder freigegebene Zugriffsanfrage, wie jede Route.
 * - Mitgestalten: Besitzerin (`LibraryService.isOwner`, wie `requireOwner`)
 *   oder aktive Mitgliedschaft mit Rolle `co-creator`
 *   (`getActiveMemberRole`). Genau die Rollen, mit denen `libraries.meine`
 *   eine Library als „owner“ oder „co-creator“ meldet.
 *
 * Entstanden, als `isCoCreatorOrOwner` noch ueber `getLibrary` pruefte und
 * damit auch Leserinnen durchliess (Befund Welle H3). Seit E14 (07.12.2026)
 * prueft `isCoCreatorOrOwner` dieselben Rollen wie hier. Ein Geraet darf nie
 * mehr als die Person im Browser.
 */
import 'server-only'
import { istArchivGesperrt } from '@/lib/repositories/library-feldpflege'
import { getActiveMemberRole } from '@/lib/repositories/library-members-repo'
import { geteilterZugang } from '@/lib/repositories/library-geteilter-zugang'
import { LibraryService } from '@/lib/services/library-service'
import type { Library } from '@/types/library'
import type { FernRecht } from './fern-eintrag'

/** Darf die Person in der Library mitgestalten? */
async function darfMitgestalten(userEmail: string, libraryId: string): Promise<boolean> {
  if (await LibraryService.getInstance().isOwner(userEmail, libraryId)) return true
  // Ohne geteilten Zugang (SQL-Datenhaltung) gibt es keine Mitglieder.
  const zugang = await geteilterZugang()
  if (!zugang.moeglich(libraryId)) return false
  return (await getActiveMemberRole(libraryId, userEmail)) === 'co-creator'
}

/**
 * Die Library der Web-Instanz, wenn die Person sie mit diesem Recht
 * erreichen darf; sonst `null` (die Route antwortet 403).
 */
export async function libraryMitRecht(recht: FernRecht, userEmail: string, libraryId: string): Promise<Library | null> {
  const library = await LibraryService.getInstance().getLibrary(userEmail, libraryId)
  if (!library) return null
  switch (recht) {
    case 'library-lesen':
    case 'library-eigenes':
      // Bruecke und Geraet lesen Archivinhalte; wer nur Felder pflegt, arbeitet in der Galerie.
      return (await istArchivGesperrt(libraryId, userEmail)) ? null : library
    case 'library-mitgestalten':
      return (await darfMitgestalten(userEmail, libraryId)) ? library : null
    case 'person':
    case 'geraet':
      throw new Error(`Recht ${recht} ist an keine Library gebunden.`)
    default: {
      const unbekannt: never = recht
      throw new Error(`Unbekanntes Recht eines Fern-Aufrufs: ${String(unbekannt)}`)
    }
  }
}
