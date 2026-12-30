/**
 * @fileoverview Feldpflege: Zusatz an einer Mitgliedschaft als Mitwirkende
 * (ADR 0011, Nachtrag 30.12.2026).
 *
 * Keine eigene Rolle, sondern ein Zusatz wie die Prozessbegleitung: Eine aktive
 * Mitgliedschaft mit Rolle `contributor` und `feldpflege: true` ändert an
 * veröffentlichten Einträgen genau die Felder, die die Library dafür freigibt
 * (`gallery.facets[].pflege`), und sonst nichts. Das Archiv bleibt für diese
 * Personen zu (`istArchivGesperrt`): Der Zusatz lässt sich auch an Menschen
 * vergeben, die nur an einzelnen Feldern arbeiten.
 *
 * Owner und Co-Creators brauchen den Zusatz nicht, sie dürfen ohnehin mehr.
 */

import 'server-only'
import { normalizeEmail } from '@/lib/auth/user-email'
import { verlangeMongoDb } from '@/lib/db/umsetzung'
import { getCollection } from '@/lib/mongodb-service'
import { geteilterZugang } from '@/lib/repositories/library-geteilter-zugang'
import { getMember, isCoCreatorOrOwner, isLibraryOwner } from '@/lib/repositories/library-members-repo'
import type { LibraryMember } from '@/types/library-members'

async function hatZusatz(libraryId: string, userEmail: string): Promise<boolean> {
  const zugang = await geteilterZugang(libraryId)
  if (!zugang.moeglich(libraryId)) return false
  return zugang.pflegtFelder(libraryId, normalizeEmail(userEmail))
}

/** Darf die Person die pflegbaren Felder ändern? Owner, Co-Creators und Mitwirkende mit Zusatz. */
export async function darfFelderPflegen(libraryId: string, userEmail: string): Promise<boolean> {
  return (await isCoCreatorOrOwner(libraryId, userEmail)) || hatZusatz(libraryId, userEmail)
}

/** Bleiben Archivdateien für diese Person zu? Ja für Mitwirkende mit Zusatz; alle anderen lesen wie bisher. */
export async function istArchivGesperrt(libraryId: string, userEmail: string): Promise<boolean> {
  if (await isLibraryOwner(libraryId, userEmail)) return false
  return hatZusatz(libraryId, userEmail)
}

/** Archivzugriff einer Person, die nur Felder pflegt. */
export class ArchivGesperrtFehler extends Error {
  readonly status = 403
  constructor() {
    super('Mit dem Zusatz „Feldpflege“ sind die Dateien im Archiv nicht zugänglich.')
    this.name = 'ArchivGesperrtFehler'
  }
}

/** Fehler beim Setzen des Zusatzes; die Route antwortet damit 400 bzw. 404. */
export class FeldpflegeZusatzFehler extends Error {
  constructor(message: string, readonly status: 400 | 404) {
    super(message)
    this.name = 'FeldpflegeZusatzFehler'
  }
}

/** Setzt oder entfernt den Zusatz, nur bei aktiver Rolle `contributor`. Wer das darf, prüft der Aufrufer. */
export async function setzeFeldpflege(libraryId: string, userEmail: string, wert: boolean): Promise<LibraryMember> {
  verlangeMongoDb('library_members')
  const mitglied = await getMember(libraryId, userEmail)
  if (!mitglied) throw new FeldpflegeZusatzFehler(`${userEmail} ist kein Mitglied dieser Library`, 404)
  const status = mitglied.status ?? 'active'
  if (mitglied.role !== 'contributor' || status !== 'active') {
    throw new FeldpflegeZusatzFehler(
      `Feldpflege gibt es nur an einer aktiven Mitgliedschaft als Mitwirkende — ${userEmail} ist ${mitglied.role} (${status}).`,
      400,
    )
  }
  const col = await getCollection<LibraryMember>('library_members')
  await col.updateOne(
    // Mit Rolle: Wechselt sie gerade, bekommt die neue Rolle den Zusatz nicht.
    { libraryId, userEmail: mitglied.userEmail, role: 'contributor' },
    wert ? { $set: { feldpflege: true } } : { $unset: { feldpflege: '' as const } },
  ).then((r) => {
    if (r.matchedCount === 0) throw new FeldpflegeZusatzFehler('Die Mitgliedschaft hat sich gerade geändert. Bitte neu laden.', 400)
  })
  const ergebnis: LibraryMember = { ...mitglied, status }
  if (wert) ergebnis.feldpflege = true
  else delete ergebnis.feldpflege
  return ergebnis
}
