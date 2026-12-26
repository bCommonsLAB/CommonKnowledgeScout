/**
 * Wer erfaehrt von einer Einladung? Owner, aktive Co-Creators und Moderation,
 * ohne die einladende Person (Owner 26.12.2026). EINE Funktion fuer beides: was
 * der Dialog vor dem Absenden zeigt und an wen die Mails gehen.
 */

import 'server-only'
import crypto from 'crypto'
import { normalizeEmail } from '@/lib/auth/user-email'
import { verlangeClerkNamen } from '@/lib/library-access/mitglieder-fuer-begleitung'
import { listMembers } from '@/lib/repositories/library-members-repo'
import { LibraryService } from '@/lib/services/library-service'
import type { EinladungsVorschau, KreisRolle } from '@/types/library-einladung'
import type { EinladeRecht } from './recht'

export interface KreisPerson {
  email: string
  name: string | null
  rolle: KreisRolle
  begleitet: boolean
}

export interface InformierterKreis {
  owner: string
  personen: KreisPerson[]
  /** Kennzeichen des Kreises aus Dokument-Schluesseln und Namen, nie aus Adressen. */
  stand: string
}

/** Wirft, wenn Owner oder Namen nicht zu ermitteln sind: Dann wird nichts angezeigt und nichts abgesendet. */
export async function informierterKreis(libraryId: string, einladend: string): Promise<InformierterKreis> {
  const gefunden = await LibraryService.getInstance().findOwnerEmailForLibraryId(libraryId)
  if (!gefunden) throw new Error(`Owner der Library ${libraryId} nicht gefunden — niemand informiert, nichts eingeladen`)
  const owner = normalizeEmail(gefunden)
  const alle = new Map<string, { schluessel: string; rolle: KreisRolle; begleitet: boolean }>([[owner, { schluessel: 'owner', rolle: 'owner', begleitet: false }]])
  for (const m of await listMembers(libraryId)) {
    if (m.status !== 'active' || (m.role !== 'co-creator' && m.role !== 'moderator')) continue
    const email = normalizeEmail(m.userEmail)
    if (!alle.has(email)) alle.set(email, { schluessel: String((m as { _id?: unknown })._id), rolle: m.role, begleitet: m.prozessbegleitung === true })
  }
  alle.delete(normalizeEmail(einladend))
  const namen = await verlangeClerkNamen([...alle.keys()])
  const eintraege = [...alle].map(([email, rest]) => ({ email, name: namen.get(email) ?? null, ...rest }))
  const stand = crypto.createHash('sha256')
    .update(JSON.stringify(eintraege.map((e) => [e.schluessel, e.rolle, e.name]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))))
    .digest('hex')
  return { owner, personen: eintraege.map(({ email, name, rolle, begleitet }) => ({ email, name, rolle, begleitet })), stand }
}

/** Fuer die Oberflaeche: Namen und Rollen, keine Adressen. */
export function alsVorschau(kreis: InformierterKreis, recht: EinladeRecht): EinladungsVorschau {
  return {
    rollen: [...recht.rollen],
    informierte: kreis.personen.map(({ name, rolle, begleitet }) => ({ name, rolle, begleitet })),
    stand: kreis.stand,
  }
}
