/**
 * @fileoverview Prozessbegleitung: Zusatz an einer Co-Creator-Mitgliedschaft
 * und die EINE Pruefung fuer die Stufe `einrichten` (Vorhaben 5, Welle BR6).
 *
 * Owner-Entscheid 20.12.2026 (Weg a): Die Prozessbegleitung ist keine eigene
 * Rolle, sondern ein Zusatz an einer aktiven Mitgliedschaft mit Rolle
 * `co-creator` (Feld `LibraryMember.prozessbegleitung`). Diese Person redet mit
 * und haelt zusaetzlich den Rahmen (`docs/concepts/rollen-im-dialog.md`), aber
 * gibt nie Gast (Speicher, Zugaenge, Adresse, oeffentlich schalten).
 * Moderation bleibt getrennt und bekommt `einrichten` nicht.
 *
 * Eigene Datei neben `library-members-repo.ts` (dort stehen
 * `isLibraryOwner` und `isCoCreatorOrOwner`), weil jene Datei die
 * 200-Zeilen-Grenze schon ueberschreitet. Keine zweite Umsetzung derselben
 * Regel: Bruecke (`werkzeug-rechte-pruefen.ts`), MCP-Werkzeuge und App-Routen
 * fragen alle `darfEinrichten`.
 */

import 'server-only'
import { getCollection } from '@/lib/mongodb-service'
import { verlangeMongoDb } from '@/lib/db/umsetzung'
import { normalizeEmail } from '@/lib/auth/user-email'
import { geteilterZugang } from '@/lib/repositories/library-geteilter-zugang'
import { LibraryService } from '@/lib/services/library-service'
import { getMember, isLibraryOwner } from '@/lib/repositories/library-members-repo'
import type { LibraryMember } from '@/types/library-members'

/**
 * Darf die Person die Library EINRICHTEN (Stufe `einrichten`, Begleiten)?
 * Ja fuer den Owner (Besitz) und fuer eine aktive Co-Creator-Mitgliedschaft mit
 * Zusatz `prozessbegleitung`. Nein fuer Co-Creators ohne Zusatz, Moderation,
 * Mitwirkende, Leserinnen und offene Einladungen.
 *
 * Ohne geteilten Zugang (SQL-Datenhaltung) gibt es keine Mitglieder: dann
 * ausdruecklich nur der Owner — wie `isCoCreatorOrOwner`.
 */
export async function darfEinrichten(libraryId: string, userEmail: string): Promise<boolean> {
  if (await isLibraryOwner(libraryId, userEmail)) return true
  const zugang = await geteilterZugang(libraryId)
  if (!zugang.moeglich(libraryId)) return false
  return zugang.begleitet(libraryId, normalizeEmail(userEmail))
}

/** Wirft mit Klartext, wenn die Person nicht einrichten darf (fuer MCP-Werkzeuge). */
export async function verlangeEinrichten(libraryId: string, userEmail: string, was: string): Promise<void> {
  if (await darfEinrichten(libraryId, userEmail)) return
  throw new Error(
    `${was} gehört zum Begleiten der Library ${libraryId} (Stufe „einrichten“) — das dürfen der Owner und die Prozessbegleitung.`,
  )
}

/**
 * E-Mail des Nutzer-Dokuments, in dem die Library gespeichert ist (Owner).
 * `LibraryService.updateLibrary(email, …)` schreibt in das Dokument dieser
 * Person und LEGT die Library dort an, wenn sie fehlt. Wer als
 * Prozessbegleitung Einstellungen speichert, muss deshalb ins Dokument des
 * Owners schreiben, nie ins eigene. Wirft, wenn die Person nicht einrichten
 * darf oder kein Owner-Dokument zu finden ist — kein stilles Ausweichen.
 */
export async function speicherEmailFuerEinrichten(libraryId: string, userEmail: string): Promise<string> {
  if (await isLibraryOwner(libraryId, userEmail)) return userEmail
  await verlangeEinrichten(libraryId, userEmail, 'Library-Einstellungen speichern')
  const owner = await LibraryService.getInstance().findOwnerEmailForLibraryId(libraryId)
  if (!owner) throw new Error(`Owner der Library ${libraryId} nicht gefunden — Einstellungen nicht gespeichert`)
  return owner
}

/** Fehler beim Setzen des Zusatzes; die Route antwortet damit 400 bzw. 404. */
export class ProzessbegleitungFehler extends Error {
  constructor(message: string, readonly status: 400 | 404) {
    super(message)
    this.name = 'ProzessbegleitungFehler'
  }
}

/**
 * Setzt oder entfernt den Zusatz an einer Mitgliedschaft. Nur bei aktiver
 * Rolle `co-creator`; bei jeder anderen Rolle oder offener Einladung laut
 * abgelehnt (`ProzessbegleitungFehler`), nicht still ignoriert. Wer den
 * Zusatz setzen darf (Owner und Prozessbegleitung), prueft der Aufrufer.
 */
export async function setzeProzessbegleitung(
  libraryId: string,
  userEmail: string,
  wert: boolean,
  /** Wie die Person in Fehlermeldungen heisst; fuer die Begleitung nie die E-Mail (Owner-Entscheid 21.12.2026). */
  bezeichnung: string = userEmail,
): Promise<LibraryMember> {
  verlangeMongoDb('library_members')
  const mitglied = await getMember(libraryId, userEmail)
  if (!mitglied) throw new ProzessbegleitungFehler(`${bezeichnung} ist kein Mitglied dieser Library`, 404)
  const status = mitglied.status ?? 'active'
  if (mitglied.role !== 'co-creator' || status !== 'active') {
    throw new ProzessbegleitungFehler(
      `Prozessbegleitung gibt es nur an einer aktiven Co-Creator-Mitgliedschaft — ${bezeichnung} ist ${mitglied.role} (${status}).`,
      400,
    )
  }
  const col = await getCollection<LibraryMember>('library_members')
  const aenderung = wert ? { $set: { prozessbegleitung: true } } : { $unset: { prozessbegleitung: '' as const } }
  await col.updateOne({ libraryId, userEmail: mitglied.userEmail }, aenderung)
  const ergebnis: LibraryMember = { ...mitglied, status }
  if (wert) ergebnis.prozessbegleitung = true
  else delete ergebnis.prozessbegleitung
  return ergebnis
}
