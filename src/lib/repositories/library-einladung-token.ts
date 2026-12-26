/** Einladung erneut senden: neuer Token, aber nicht oefter als alle zehn Minuten (26.12.2026). */

import 'server-only'
import crypto from 'crypto'
import type { Filter } from 'mongodb'
import { getAccessRequestsCollection } from '@/lib/repositories/library-access-repo'
import { getMembersCollection } from '@/lib/repositories/library-members-repo'
import type { LibraryAccessRequest } from '@/types/library-access'
import type { LibraryMember } from '@/types/library-members'

/** So lange nach dem letzten Versand geht dieselbe Einladung nicht noch einmal hinaus. */
export const ERNEUT_SENDEN_NACH_MS = 10 * 60_000

/** Neuer Token fuers erneute Senden; `null`: gerade erst gesendet oder nicht mehr offen. */
export async function erneuereToken(
  ziel: { art: 'mitglied' | 'wechsel'; libraryId: string; userEmail: string } | { art: 'gast'; libraryId: string; id: string }, jetzt: Date = new Date(),
): Promise<string | null> {
  const inviteToken = crypto.randomBytes(32).toString('base64url')
  const vor = ziel.art === 'wechsel' ? 'rollenwechsel.' : ''
  const frei = {
    libraryId: ziel.libraryId, ...(vor ? { rollenwechsel: { $exists: true } } : { status: 'pending' }),
    $or: [{ [`${vor}zuletztGesendet`]: { $exists: false } }, { [`${vor}zuletztGesendet`]: { $lt: new Date(jetzt.getTime() - ERNEUT_SENDEN_NACH_MS) } }],
  }
  const setzen = { $set: { [`${vor}inviteToken`]: inviteToken, [`${vor}zuletztGesendet`]: jetzt } }
  const res = ziel.art === 'gast'
    ? await (await getAccessRequestsCollection()).updateOne({ ...frei, id: ziel.id } as Filter<LibraryAccessRequest>, setzen)
    : await (await getMembersCollection()).updateOne({ ...frei, userEmail: ziel.userEmail } as Filter<LibraryMember>, setzen)
  return res.modifiedCount === 1 ? inviteToken : null
}
