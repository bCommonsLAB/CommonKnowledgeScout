/**
 * @fileoverview Geteilter Zugang zu einer Library (Mitglied oder genehmigte Anfrage).
 *
 * @description
 * Eine Faehigkeit statt einer zweiten Umsetzung (`library-lebenszyklus.plan.md`
 * §11.3): `library_members` und `library_access_requests` gibt es nur in
 * MongoDB (§11.2 „nein“). `LibraryService` fragt zuerst `moeglich(libraryId)`
 * und prueft erst dann den Zugang. Die Frage geht je Library an die Umsetzung,
 * damit sie sich spaeter je Library anders beantworten laesst (Zielbild
 * Betriebsarten §11, Leitplanke 2) — heute: MongoDB ja, SQL nein.
 *
 * Eigene Datei statt Import aus `library-members-repo`/`library-access-repo`,
 * weil beide `LibraryService` importieren (zirkulaere Abhaengigkeit).
 */

import 'server-only'
import { getCollection } from '@/lib/mongodb-service'
import { buildCaseInsensitiveEmailRegex } from '@/lib/auth/user-email'
import { waehleUmsetzung } from '@/lib/db/umsetzung'

export interface GeteilterZugang {
  /** Kann es zu dieser Library geteilten Zugang (Mitglieder, Zugriffsanfragen) geben? */
  moeglich(libraryId: string): boolean
  /** Aktive Co-Creator-Mitgliedschaft oder genehmigte Anfrage? Wirft, wenn `moeglich` nein sagt. */
  hatZugang(libraryId: string, normalizedEmail: string): Promise<boolean>
}

const mongoGeteilterZugang = (): GeteilterZugang => ({
  moeglich: () => true,
  async hatZugang(libraryId, normalizedEmail) {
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
  },
})

/** SQL kennt keine Mitglieder und Zugriffsanfragen (§11.2): kein geteilter Zugang. */
const ohneGeteiltenZugang = (): GeteilterZugang => ({
  moeglich: () => false,
  async hatZugang(libraryId) {
    throw new Error(
      `Geteilter Zugang zu Library ${libraryId} ist in dieser Datenhaltung nicht moeglich: ` +
        'library_members und library_access_requests haben keine SQL-Umsetzung (Plan library-lebenszyklus §11.2).',
    )
  },
})

/**
 * Verbundene Library (Welle H2): Ob die Person sie lesen darf, entscheidet die
 * Web-Instanz bei JEDEM Aufruf (Fern-Route, Recht `library-lesen`); der
 * Steckbrief kam schon nur mit diesem Recht. Auf dem Geraet gibt es keine
 * zweite, eigene Pruefung, die davon abweichen koennte.
 */
const zugangUeberWebInstanz = (): GeteilterZugang => ({
  moeglich: () => true,
  hatZugang: async () => true,
})

/** Umsetzung nach `KS_DB_MODE`; fuer eine verbundene Library die Pruefung der Web-Instanz. */
export function geteilterZugang(libraryId?: string): Promise<GeteilterZugang> {
  return waehleUmsetzung(
    { mongodb: mongoGeteilterZugang, postgres: ohneGeteiltenZugang, webInstanz: zugangUeberWebInstanz },
    libraryId === undefined ? undefined : { libraryId },
  )
}
