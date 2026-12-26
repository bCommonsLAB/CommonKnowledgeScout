/**
 * Einladung zurueckziehen bzw. Person entfernen (Owner 26.12.2026). Der Owner
 * darf beides, die Moderation bei Gaesten (wie bisher), die einladende Person
 * nur ihre eigene Einladung und nur, solange sie offen ist.
 */

import 'server-only'
import { normalizeEmail } from '@/lib/auth/user-email'
import { invalidateLibraryContextCache } from '@/lib/chat/loader'
import { invalidateAccessCheckCache } from '@/lib/library-access/access-check-cache'
import { findeEinladung, loescheEinladung, type EinladungsSatz } from '@/lib/repositories/library-einladungen-repo'
import { EinladungFehler } from './fehler'
import { verlangeEinladeRecht, type EinladeRecht } from './recht'

export function darfZuruecknehmen(satz: Pick<EinladungsSatz, 'art' | 'status' | 'eingeladenVon'>, recht: EinladeRecht, email: string): boolean {
  if (recht.als === 'owner') return true
  if (recht.als === 'moderator' && satz.art === 'gast') return true
  return satz.status === 'offen' && satz.eingeladenVon === normalizeEmail(email)
}

export async function nimmEinladungZurueck(libraryId: string, einladungId: string, email: string): Promise<'zurueckgezogen' | 'entfernt'> {
  const recht = await verlangeEinladeRecht(libraryId, email)
  const satz = await findeEinladung(libraryId, einladungId)
  if (!satz) throw new EinladungFehler('Diese Einladung gibt es nicht mehr.', 404)
  if (!darfZuruecknehmen(satz, recht, email)) {
    throw new EinladungFehler(satz.eingeladenVon === normalizeEmail(email)
      ? 'Die Einladung ist schon angenommen. Entfernen kann die Person nur der Owner.'
      : 'Das darf nur der Owner oder wer eingeladen hat.', 403)
  }
  if (!(await loescheEinladung(satz))) throw new EinladungFehler('An der Einladung hat sich gerade etwas geändert. Bitte noch einmal ansehen.', 409)
  invalidateAccessCheckCache(libraryId, satz.email)
  invalidateLibraryContextCache(libraryId)
  return satz.status === 'offen' ? 'zurueckgezogen' : 'entfernt'
}
