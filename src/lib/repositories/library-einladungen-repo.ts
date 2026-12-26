/**
 * @fileoverview Einladungen anlegen, zuruecknehmen und Einwaende festhalten
 * (Owner 26.12.2026).
 *
 * Zwei Sammlungen tragen Einladungen: `library_members` (Co-Creator,
 * Moderation, Mitwirkende) und `library_access_requests` (Gaeste). Diese Datei
 * gibt beiden dieselbe Form ({@link EinladungsSatz}). Jede Aenderung prueft den
 * Stand mit, den sie gelesen hat: Von gleichzeitigen Versuchen gelingt einer,
 * nur er loest Mails aus.
 */

import 'server-only'
import crypto from 'crypto'
import type { Filter } from 'mongodb'
import { buildCaseInsensitiveEmailRegex, normalizeEmail } from '@/lib/auth/user-email'
import { getAccessRequestsCollection } from '@/lib/repositories/library-access-repo'
import { getMembersCollection } from '@/lib/repositories/library-members-repo'
import { alsOffeneEinladung } from '@/lib/repositories/library-rollenwechsel'
import type { LibraryAccessRequest } from '@/types/library-access'
import type { EinladeRolle, EinladungsAngaben, Einwand, InformiertePerson } from '@/types/library-einladung'
import type { LibraryMember } from '@/types/library-members'

export interface EinladungsSatz extends EinladungsAngaben {
  /** `wechsel`: neue Rolle fuer jemanden, der schon mitarbeitet. */
  art: 'mitglied' | 'gast' | 'wechsel'
  id: string
  libraryId: string
  email: string
  rolle: EinladeRolle
  status: 'offen' | 'aktiv' | 'beendet'
  eingeladenVon: string
}

export interface NeueEinladung {
  /** Aus {@link neueEinladungsId}; steht fest, bevor die Einladung angelegt ist. */
  id: string
  libraryId: string
  email: string
  von: string
  inviteToken: string
  angaben: EinladungsAngaben
}

const doppelt = (error: unknown): boolean => (error as { code?: unknown } | null)?.code === 11000
const angabenVon = (e: EinladungsAngaben): EinladungsAngaben => ({
  nachricht: e.nachricht, eingeladenAls: e.eingeladenAls, informiert: e.informiert, einwaende: e.einwaende, zuletztGesendet: e.zuletztGesendet,
})
const neueId = (...teile: Array<string | null>): string => crypto.createHash('sha256').update(JSON.stringify(teile)).digest('hex')

/** Einladung als gemeinsame Form; `null` fuer Eintraege von vor dem 26.12.2026 ohne Kennung. */
export function satzAusMitglied(m: LibraryMember): EinladungsSatz | null {
  if (!m.einladungId || m.role === 'owner') return null
  const status = m.status ?? 'active'
  return {
    ...angabenVon(m), art: 'mitglied', id: m.einladungId, libraryId: m.libraryId, email: normalizeEmail(m.userEmail), rolle: m.role,
    status: status === 'active' ? 'aktiv' : status === 'pending' ? 'offen' : 'beendet', eingeladenVon: normalizeEmail(m.addedBy),
  }
}

/** Offenes Angebot einer neuen Rolle; `null` ohne Angebot. */
export function satzAusWechsel(m: LibraryMember): EinladungsSatz | null {
  const angebot = alsOffeneEinladung(m)
  const satz = angebot && satzAusMitglied(angebot)
  return satz && { ...satz, art: 'wechsel' }
}

export function satzAusGast(a: LibraryAccessRequest): EinladungsSatz | null {
  if (a.source !== 'moderatorInvite' || !a.invitedBy) return null
  return {
    ...angabenVon(a), art: 'gast', id: a.id, libraryId: a.libraryId, email: normalizeEmail(a.userEmail), rolle: 'reader',
    status: a.status === 'approved' ? 'aktiv' : a.status === 'pending' ? 'offen' : 'beendet', eingeladenVon: normalizeEmail(a.invitedBy),
  }
}

/** Alle Gast-Eintraege einer Person, neueste zuerst; aeltere Eintraege ohne Beachtung der Gross-/Kleinschreibung. */
export async function gastEintraege(libraryId: string, email: string): Promise<LibraryAccessRequest[]> {
  const col = await getAccessRequestsCollection()
  return col.find({ libraryId, userEmail: { $regex: buildCaseInsensitiveEmailRegex(email) } }).sort({ requestedAt: -1 }).toArray()
}

/** Kennung einer neuen Einladung; bei Gaesten folgt sie aus dem vorigen Eintrag, darum gelingt das Anlegen nur einmal. */
export const neueEinladungsId = (rolle: EinladeRolle, libraryId: string, email: string, vorigerGast: string | null): string =>
  rolle === 'reader' ? neueId('einladung', libraryId, normalizeEmail(email), vorigerGast) : crypto.randomUUID()

/**
 * Legt eine Mitglieds-Einladung an oder ersetzt `bisher` (abgelehnt). Wer schon
 * mitarbeitet, bekommt ein Angebot (`bieteRolleAn`). `null`: Jemand war schneller.
 */
export async function legeMitgliedEinladungAn(
  neu: NeueEinladung, rolle: Exclude<EinladeRolle, 'reader'>, bisher: LibraryMember | null, jetzt: Date = new Date(),
): Promise<EinladungsSatz | null> {
  const col = await getMembersCollection()
  const felder = {
    role: rolle, status: 'pending' as const, inviteToken: neu.inviteToken, einladungId: neu.id,
    addedAt: jetzt, addedBy: normalizeEmail(neu.von), zuletztGesendet: jetzt, ...neu.angaben,
  }
  const doc: LibraryMember = { libraryId: neu.libraryId, userEmail: bisher?.userEmail ?? normalizeEmail(neu.email), ...felder }
  if (!bisher) {
    try {
      await col.insertOne(doc)
    } catch (error) {
      if (doppelt(error)) return null
      throw error
    }
    return satzAusMitglied(doc)
  }
  const wieGelesen = {
    libraryId: neu.libraryId, userEmail: bisher.userEmail, role: bisher.role,
    status: bisher.status ?? { $exists: false }, einladungId: bisher.einladungId ?? { $exists: false },
  } as Filter<LibraryMember>
  // Neue Einladung = neue Rolle: Zusatz Prozessbegleitung (BR6) und alte Einwaende gelten nicht weiter.
  const weg = { acceptedAt: '' as const, declinedAt: '' as const, prozessbegleitung: '' as const, einwaende: '' as const,
    ...(felder.nachricht === undefined ? { nachricht: '' as const } : {}), ...(felder.eingeladenAls === undefined ? { eingeladenAls: '' as const } : {}), informiert: '' as const }
  const res = await col.updateOne(wieGelesen, { $set: felder, $unset: weg })
  return res.modifiedCount === 1 ? satzAusMitglied(doc) : null
}

/** Legt eine Gast-Einladung an. `null`: Jemand war schneller. */
export async function legeGastEinladungAn(neu: NeueEinladung, jetzt: Date = new Date()): Promise<EinladungsSatz | null> {
  const email = normalizeEmail(neu.email)
  const doc: LibraryAccessRequest = {
    id: neu.id, libraryId: neu.libraryId, userEmail: email,
    // Nie aus der Adresse abgeleitet: ohne Namen steht hier die Adresse selbst (sieht nur der Server und wer verwaltet).
    userName: neu.angaben.eingeladenAls ?? email,
    status: 'pending', source: 'moderatorInvite', invitedBy: normalizeEmail(neu.von), inviteToken: neu.inviteToken,
    requestedAt: jetzt, zuletztGesendet: jetzt, ...neu.angaben,
  }
  try {
    await (await getAccessRequestsCollection()).insertOne(doc)
  } catch (error) {
    if (doppelt(error)) return null
    throw error
  }
  return satzAusGast(doc)
}

export async function findeEinladung(libraryId: string, id: string): Promise<EinladungsSatz | null> {
  const mitglied = await (await getMembersCollection()).findOne({ libraryId, einladungId: id })
  if (mitglied) return satzAusMitglied(mitglied)
  const wechsel = await (await getMembersCollection()).findOne({ libraryId, 'rollenwechsel.id': id } as Filter<LibraryMember>)
  if (wechsel) return satzAusWechsel(wechsel)
  const gast = await (await getAccessRequestsCollection()).findOne({ libraryId, id })
  return gast ? satzAusGast(gast) : null
}

/**
 * Aendert die Einladung dort, wo sie gerade steht: Ein Angebot kann zwischen Lesen
 * und Schreiben angenommen sein, dann steht es an der Mitgliedschaft selbst.
 */
async function aendere(satz: EinladungsSatz, wie: (vor: string) => { nur?: object; tue: object }): Promise<boolean> {
  const { libraryId, id } = satz
  const direkt = wie('')
  if (satz.art === 'gast') {
    return (await (await getAccessRequestsCollection()).updateOne({ libraryId, id, ...direkt.nur }, direkt.tue)).modifiedCount === 1
  }
  const col = await getMembersCollection()
  if (satz.art === 'wechsel') {
    const angebot = wie('rollenwechsel.')
    const res = await col.updateOne({ libraryId, 'rollenwechsel.id': id, ...angebot.nur } as Filter<LibraryMember>, angebot.tue)
    if (res.matchedCount === 1) return res.modifiedCount === 1
  }
  return (await col.updateOne({ libraryId, einladungId: id, ...direkt.nur }, direkt.tue)).modifiedCount === 1
}

/** Haelt fest, bei wem der Mailversand geklappt hat. */
export async function vermerkeInformiert(satz: EinladungsSatz, informiert: InformiertePerson[]): Promise<void> {
  await aendere(satz, (vor) => ({ tue: { $set: { [`${vor}informiert`]: informiert } } }))
}

/** `false`: Die Person hat ihren Einwand schon geaeussert oder die Einladung gibt es nicht mehr. */
export const fuegeEinwandHinzu = (satz: EinladungsSatz, einwand: Einwand): Promise<boolean> =>
  aendere(satz, (vor) => ({ nur: { [`${vor}einwaende.von`]: { $ne: einwand.von } }, tue: { $push: { [`${vor}einwaende`]: einwand } } }))

/** Loescht die Einladung bzw. Mitgliedschaft genau in dem Stand, der gelesen wurde; bei `wechsel` nur das Angebot. */
export async function loescheEinladung(satz: EinladungsSatz): Promise<boolean> {
  const { libraryId, id } = satz
  if (satz.art === 'wechsel') {
    const res = await (await getMembersCollection()).updateOne({ libraryId, 'rollenwechsel.id': id } as Filter<LibraryMember>, { $unset: { rollenwechsel: '' } })
    return res.modifiedCount === 1
  }
  const res = satz.art === 'mitglied'
    ? await (await getMembersCollection()).deleteOne({
        libraryId, einladungId: id, status: satz.status === 'offen' ? 'pending' : satz.status === 'aktiv' ? 'active' : 'declined',
      })
    : await (await getAccessRequestsCollection()).deleteOne({
        libraryId, id, status: satz.status === 'offen' ? 'pending' : satz.status === 'aktiv' ? 'approved' : 'rejected',
      })
  return res.deletedCount === 1
}
