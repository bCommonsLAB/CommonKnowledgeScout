/**
 * Rollen einer Library fuer die Routen-Tests der Sicherheitswelle
 * `isModeratorOrOwner` (20.12.2026). Legt in der Mongo-Attrappe eine Library
 * mit Owner, aktivem Co-Creator, aktivem Co-Creator mit Prozessbegleitung (BR6), aktiver Moderation, aktiver Mitwirkender und
 * einer Leserin mit freigegebener Zugriffsanfrage an. Die Rechte-Funktionen
 * (`isCoCreatorOrOwner`, `isModeratorOrOwner`, `canReadLibrary`) laufen echt.
 *
 * Nutzung: Die Testdatei mockt `@/lib/mongodb-service` mit
 * `mongoServiceAttrappe()` und ruft `rollenAnlegen()` im `beforeEach`.
 */
import type { Library } from '@/types/library'
import { LibraryService } from '@/lib/services/library-service'
import { attrappe } from '../db/mongo-attrappe'
import { BESITZER, library } from '../repositories/libraries-fixtures'

export const LIB = 'lib-a'
export const OWNER = BESITZER
export const CO = 'co@example.org'
export const MODERATION = 'moderation@example.org'
export const MITWIRKEND = 'mitwirkend@example.org'
export const LESERIN = 'leserin@example.org'
/** BR6: aktiver Co-Creator mit Zusatz Prozessbegleitung (Stufe einrichten). */
export const BEGLEITUNG = 'begleitung@example.org'

/** Alle Rollen ausser Owner, mit der Erwartung je Stufe. */
export const NICHT_MITGESTALTEN = [LESERIN, MODERATION, MITWIRKEND]
export const NICHT_MODERATION = [LESERIN, CO, MITWIRKEND]

export async function rollenAnlegen(ueber: Partial<Library> = {}, config: Record<string, unknown> = {}): Promise<Library> {
  attrappe.leeren()
  const lib = library(LIB, config, ueber)
  await LibraryService.getInstance().updateUserLibraries(OWNER, [lib], 'Owner')
  const mitglieder = attrappe.sammlung('library_members')
  await mitglieder.insertOne({ libraryId: LIB, userEmail: CO, role: 'co-creator', status: 'active' })
  await mitglieder.insertOne({ libraryId: LIB, userEmail: BEGLEITUNG, role: 'co-creator', status: 'active', prozessbegleitung: true })
  await mitglieder.insertOne({ libraryId: LIB, userEmail: MODERATION, role: 'moderator', status: 'active' })
  await mitglieder.insertOne({ libraryId: LIB, userEmail: MITWIRKEND, role: 'contributor', status: 'active' })
  await attrappe.sammlung('library_access_requests').insertOne({ libraryId: LIB, userEmail: LESERIN, status: 'approved' })
  return lib
}
