/**
 * @fileoverview Geteilter Zugang zu einer Library (Mitglied oder genehmigte Anfrage).
 *
 * @description
 * Liest `library_members` und `library_access_requests` für die Prüfung in
 * `LibraryService.getLibrary`. Eigene Datei statt Import aus
 * `library-members-repo`/`library-access-repo`, weil beide `LibraryService`
 * importieren (zirkuläre Abhängigkeit). Beide Sammlungen sind auf dem Desktop
 * „nein“ (`library-lebenszyklus.plan.md` §11): dort entscheidet eine Fähigkeit
 * der Anmelde-Schicht, nicht eine zweite Umsetzung dieser Abfrage.
 */

import { getCollection } from '@/lib/mongodb-service'
import { buildCaseInsensitiveEmailRegex } from '@/lib/auth/user-email'

/** Aktive Co-Creator-Mitgliedschaft (auch Altdaten ohne Status) oder genehmigte Zugriffsanfrage? */
export async function hatGeteiltenZugang(libraryId: string, normalizedEmail: string): Promise<boolean> {
  const membersCol = await getCollection('library_members')
  const activeFilter = { $or: [{ status: 'active' }, { status: { $exists: false } }] }

  const member =
    (await membersCol.findOne({ libraryId, userEmail: normalizedEmail, ...activeFilter })) ??
    (await membersCol.findOne({
      libraryId,
      userEmail: { $regex: buildCaseInsensitiveEmailRegex(normalizedEmail) },
      ...activeFilter,
    }))
  if (member) return true

  const accessCol = await getCollection('library_access_requests')
  const accessRequest = await accessCol.findOne({ libraryId, userEmail: normalizedEmail, status: 'approved' })
  return !!accessRequest
}
