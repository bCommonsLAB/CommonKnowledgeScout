/**
 * Einladung annehmen oder ablehnen: ein Weg fuer den Link in der Mail und das
 * Popup beim Start (26.12.2026).
 *
 * Beide boten dieselbe Einladung an. Der Link nimmt sie sofort an; wer danach im
 * Popup auf „Annehmen“ klickte, bekam „Fehler“, weil es keine offene Einladung
 * mehr gab (Befund Handbuch-Probedurchgang). Darum gilt: Wer schon dabei ist, bekommt
 * auf „Annehmen“ ein Ja.
 */

import 'server-only'
import { normalizeEmail } from '@/lib/auth/user-email'
import { invalidateLibraryContextCache } from '@/lib/chat/loader'
import { invalidateAccessCheckCache } from '@/lib/library-access/access-check-cache'
import { beantworteGastEinladung } from '@/lib/repositories/library-access-repo'
import { gastEintraege } from '@/lib/repositories/library-einladungen-repo'
import { acceptMemberByEmail, declineMemberByEmail, getMember } from '@/lib/repositories/library-members-repo'
import { lehneRolleAb, nimmRolleAn } from '@/lib/repositories/library-rollenwechsel'
import { meldePersonenEreignis } from '@/lib/urheberschaft/personen-ereignis'
import type { EinladeRolle } from '@/types/library-einladung'
import { EinladungFehler } from './fehler'

export const NICHT_MEHR = 'Diese Einladung gibt es nicht mehr. Vielleicht wurde sie zurückgezogen.'

/** Nach einer Annahme: sofort sichtbar und in „Was ist neu?“ festgehalten. */
export async function nachAnnahme(libraryId: string, email: string, rolle: EinladeRolle): Promise<void> {
  invalidateAccessCheckCache(libraryId, normalizeEmail(email))
  invalidateLibraryContextCache(libraryId)
  await meldePersonenEreignis(libraryId, email, { aktion: 'beigetreten', email: normalizeEmail(email), rolle })
}

async function beantworteMitglied(libraryId: string, email: string, annehmen: boolean): Promise<void> {
  const vorher = await getMember(libraryId, email)
  const geaendert = vorher?.rollenwechsel
    ? await (annehmen ? nimmRolleAn : lehneRolleAb)(vorher)
    : await (annehmen ? acceptMemberByEmail : declineMemberByEmail)(libraryId, email)
  const mitglied = await getMember(libraryId, email)
  if (geaendert) {
    if (annehmen && mitglied && mitglied.role !== 'owner') await nachAnnahme(libraryId, email, mitglied.role)
    return
  }
  const status = mitglied ? mitglied.status ?? 'active' : null
  if (status === (annehmen ? 'active' : 'declined')) return
  if (!annehmen && mitglied?.rollenwechselAbgelehntAm) return
  if (status === 'active') throw new EinladungFehler('Sie haben diese Einladung schon angenommen.', 409)
  throw new EinladungFehler(NICHT_MEHR, 404)
}

async function beantworteGast(libraryId: string, email: string, annehmen: boolean): Promise<void> {
  const alle = await gastEintraege(libraryId, email)
  const offen = alle.filter((g) => g.status === 'pending' && g.source === 'moderatorInvite')
  // Aeltere Mehrfach-Einladungen: alle offenen auf einmal, sonst kommt das Popup immer wieder.
  let beantwortet = false
  for (const einladung of offen) {
    if (await beantworteGastEinladung(einladung, annehmen ? 'approved' : 'rejected')) beantwortet = true
  }
  if (beantwortet) {
    if (annehmen) await nachAnnahme(libraryId, email, 'reader')
    return
  }
  if (alle.some((g) => g.status === 'approved')) {
    if (annehmen) return
    throw new EinladungFehler('Sie haben diese Einladung schon angenommen.', 409)
  }
  if (!annehmen && alle.some((g) => g.status === 'rejected')) return
  throw new EinladungFehler(NICHT_MEHR, 404)
}

export async function beantworteEinladung(args: { libraryId: string; art: 'member' | 'access-request'; email: string; annehmen: boolean }): Promise<void> {
  const { libraryId, art, email, annehmen } = args
  await (art === 'member' ? beantworteMitglied : beantworteGast)(libraryId, email, annehmen)
}
