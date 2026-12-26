/**
 * @fileoverview Personenliste fuer die Prozessbegleitung ohne E-Mail-Adressen
 * (Vorhaben 5, BR6; Owner-Entscheid 21.12.2026).
 *
 * Begleitende sehen je Mitglied nur einen Anzeigenamen, Rolle, Status und den
 * Zusatz — dazu eine undurchsichtige Kennung fuer den Schalter (der Schluessel
 * des Mitglied-Dokuments, aus dem sich keine Adresse ableiten laesst). Der
 * Name kommt aus Clerk (Vor-/Nachname, Benutzername), NIE aus der E-Mail
 * (also nicht `getPreferredUserDisplayName`, das auf den Adress-Praefix
 * ausweicht). Ohne Namen heisst die Person „Mitglied <n>“. Der Owner sieht
 * weiter die volle Liste.
 */

import 'server-only'
import { clerkClient } from '@/lib/auth/server'
import { normalizeEmail } from '@/lib/auth/user-email'
import { listMembers } from '@/lib/repositories/library-members-repo'
import type { LibraryMember } from '@/types/library-members'
import type { BegleitMitglied } from './begleit-mitglied'

export type { BegleitMitglied } from './begleit-mitglied'

/** Undurchsichtige Kennung: der Schluessel des Mitglied-Dokuments. */
function kennungVon(member: LibraryMember): string {
  const id = (member as LibraryMember & { _id?: unknown })._id
  if (id === undefined || id === null) throw new Error(`Mitglied ohne Dokument-Schluessel in Library ${member.libraryId}`)
  return String(id)
}

/** Reine Abbildung: Namen aus `namen` (Schluessel = normalisierte E-Mail), sonst „Mitglied <n>“. */
export function alsBegleitMitglieder(members: LibraryMember[], namen: ReadonlyMap<string, string>): BegleitMitglied[] {
  return members.map((member, index) => {
    const eintrag: BegleitMitglied = {
      kennung: kennungVon(member),
      name: namen.get(normalizeEmail(member.userEmail)) ?? `Mitglied ${index + 1}`,
      role: member.role,
      status: member.status ?? 'active',
    }
    if (member.prozessbegleitung === true) eintrag.prozessbegleitung = true
    return eintrag
  })
}

export interface ClerkNamensNutzer {
  firstName?: string | null
  lastName?: string | null
  username?: string | null
  emailAddresses?: Array<{ emailAddress: string }>
}

/** Anzeigename aus dem Konto; leer ohne Namen. Steht im Namensfeld eine Adresse, gilt sie nicht als Name. */
export function nameAusClerk(nutzer: ClerkNamensNutzer): string {
  const voll = [nutzer.firstName?.trim(), nutzer.lastName?.trim()].filter(Boolean).join(' ')
  const name = voll || nutzer.username?.trim() || ''
  return name.includes('@') ? '' : name
}

/** Clerk nimmt je Abfrage hoechstens so viele Adressen. */
const ADRESSEN_JE_ABFRAGE = 100

/** Wie {@link clerkNamen}, wirft aber, wenn die Namen nicht abrufbar sind. */
export async function verlangeClerkNamen(emails: string[]): Promise<Map<string, string>> {
  const namen = new Map<string, string>()
  const gesucht = [...new Set(emails)]
  if (gesucht.length === 0) return namen
  const client = await clerkClient()
  for (let i = 0; i < gesucht.length; i += ADRESSEN_JE_ABFRAGE) {
    const teil = gesucht.slice(i, i + ADRESSEN_JE_ABFRAGE)
    const antwort = await client.users.getUserList({ emailAddress: teil, limit: teil.length })
    for (const nutzer of antwort.data as ClerkNamensNutzer[]) {
      const name = nameAusClerk(nutzer)
      if (!name) continue
      for (const adresse of nutzer.emailAddresses ?? []) namen.set(normalizeEmail(adresse.emailAddress), name)
    }
  }
  return namen
}

/**
 * Anzeigenamen aus Clerk je normalisierter E-Mail. Ist Clerk nicht da (Modus
 * „lokal“) oder scheitert der Abruf, wird das laut geloggt und die Liste zeigt
 * neutrale Bezeichnungen — nie die Adresse (Owner-Entscheid 21.12.2026).
 */
export async function clerkNamen(emails: string[]): Promise<Map<string, string>> {
  try {
    return await verlangeClerkNamen(emails)
  } catch (error) {
    console.warn('[mitglieder-fuer-begleitung] Anzeigenamen aus Clerk nicht abrufbar — neutrale Bezeichnungen:', error instanceof Error ? error.message : error)
    return new Map()
  }
}

/** Die Liste fuer die Prozessbegleitung, ohne E-Mail-Adressen. */
export async function mitgliederFuerBegleitung(members: LibraryMember[]): Promise<BegleitMitglied[]> {
  return alsBegleitMitglieder(members, await clerkNamen(members.map((m) => normalizeEmail(m.userEmail))))
}

/** E-Mail zur Kennung — nur serverseitig; `null`, wenn die Kennung zu keinem Mitglied der Library gehoert. */
export async function emailZurKennung(libraryId: string, kennung: string): Promise<string | null> {
  const treffer = (await listMembers(libraryId)).find((m) => kennungVon(m) === kennung)
  return treffer ? treffer.userEmail : null
}
