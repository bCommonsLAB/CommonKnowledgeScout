/**
 * Neue Rolle fuer jemanden, der schon mitarbeitet (Owner 26.12.2026): Bis zur
 * Annahme gilt die alte Rolle weiter. Das Angebot steht darum im Feld
 * `rollenwechsel` NEBEN Rolle und Status; alle Rechtepruefungen lesen weiter nur
 * diese beiden. Annehmen tauscht in einem Schritt, Ablehnen entfernt das Angebot.
 */

import 'server-only'
import type { Filter } from 'mongodb'
import { buildCaseInsensitiveEmailRegex, normalizeEmail } from '@/lib/auth/user-email'
import { getMembersCollection } from '@/lib/repositories/library-members-repo'
import type { NeueEinladung } from '@/lib/repositories/library-einladungen-repo'
import type { LibraryMember, Rollenwechsel } from '@/types/library-members'

/** Das Angebot in der Form einer offenen Einladung; `null` ohne Angebot. */
export function alsOffeneEinladung(m: LibraryMember): LibraryMember | null {
  if (!m.rollenwechsel) return null
  const { id, rolle, von, am, ...rest } = m.rollenwechsel
  return { libraryId: m.libraryId, userEmail: m.userEmail, role: rolle, status: 'pending', einladungId: id, addedBy: von, addedAt: am, ...rest }
}

/** `false`: Jemand war schneller, oder die Mitgliedschaft hat sich inzwischen geaendert. */
export async function bieteRolleAn(neu: NeueEinladung, rolle: Rollenwechsel['rolle'], bisher: LibraryMember, jetzt: Date): Promise<boolean> {
  const rollenwechsel: Rollenwechsel = {
    id: neu.id, rolle, inviteToken: neu.inviteToken, von: normalizeEmail(neu.von), am: jetzt, zuletztGesendet: jetzt, ...neu.angaben,
  }
  const wieGelesen = {
    libraryId: neu.libraryId, userEmail: bisher.userEmail, role: bisher.role,
    status: bisher.status ?? { $exists: false }, rollenwechsel: { $exists: false },
  } as Filter<LibraryMember>
  const res = await (await getMembersCollection()).updateOne(wieGelesen, { $set: { rollenwechsel }, $unset: { rollenwechselAbgelehntAm: '' } })
  return res.modifiedCount === 1
}

export async function mitgliedMitAngebot(inviteToken: string): Promise<LibraryMember | null> {
  return (await getMembersCollection()).findOne({ 'rollenwechsel.inviteToken': inviteToken } as Filter<LibraryMember>)
}

/** Alle Angebote an eine Person, ohne Beachtung der Gross-/Kleinschreibung. */
export async function angeboteAn(email: string): Promise<LibraryMember[]> {
  const col = await getMembersCollection()
  return col.find({ userEmail: { $regex: buildCaseInsensitiveEmailRegex(normalizeEmail(email)) }, rollenwechsel: { $exists: true } } as Filter<LibraryMember>).toArray()
}

/** Genau das gelesene Angebot; zurueckgezogen oder schon beantwortet trifft nicht mehr. */
const genauDieses = (m: LibraryMember, w: Rollenwechsel) => ({ libraryId: m.libraryId, userEmail: m.userEmail, 'rollenwechsel.id': w.id }) as Filter<LibraryMember>

export async function nimmRolleAn(m: LibraryMember): Promise<boolean> {
  const w = m.rollenwechsel
  if (!w) return false
  const { id, rolle, von, am, inviteToken, ...angaben } = w
  // Der Token wandert mit: Wer den Link noch einmal oeffnet, ist schon dabei und bekommt keinen Fehler.
  const felder = { role: rolle, status: 'active' as const, acceptedAt: new Date(), einladungId: id, addedBy: von, addedAt: am, inviteToken, ...angaben }
  // Was zur alten Einladung gehoerte, gilt nicht weiter; auch der Zusatz Prozessbegleitung (BR6) nicht.
  const alt = (['feldpflege', 'nachricht', 'eingeladenAls', 'informiert', 'einwaende'] as const).filter((feld) => angaben[feld] === undefined)
  const weg = Object.fromEntries(['rollenwechsel', 'prozessbegleitung', ...alt].map((feld) => [feld, '' as const]))
  const res = await (await getMembersCollection()).updateOne(genauDieses(m, w), { $set: felder, $unset: weg })
  return res.modifiedCount === 1
}

/** Die alte Rolle bleibt; der Zeitpunkt verhindert, dass dasselbe Angebot sofort wiederkommt. */
export async function lehneRolleAb(m: LibraryMember): Promise<boolean> {
  if (!m.rollenwechsel) return false
  const res = await (await getMembersCollection()).updateOne(genauDieses(m, m.rollenwechsel), { $set: { rollenwechselAbgelehntAm: new Date() }, $unset: { rollenwechsel: '' } })
  return res.modifiedCount === 1
}
