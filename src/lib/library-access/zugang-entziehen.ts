/**
 * Entfernen beendet JEDEN Lesezugang einer Person: Mitgliedschaft, genehmigte
 * und offene Anfragen, Zwischenspeicher. Wer wann entzogen hat, steht an der
 * Anfrage und im Aktions-Protokoll. Neu anfragen darf die Person sofort.
 */

import 'server-only'
import { normalizeEmail } from '@/lib/auth/user-email'
import { invalidateLibraryContextCache } from '@/lib/chat/loader'
import { invalidateAccessCheckCache } from '@/lib/library-access/access-check-cache'
import { protokolliereAktion } from '@/lib/repositories/aktions-protokoll-repo'
import { entzieheZugriffsanfragen } from '@/lib/repositories/library-access-repo'
import { getMember, removeMember } from '@/lib/repositories/library-members-repo'
import { loescheZuordnungen } from '@/lib/repositories/library-zugriffsstand-repo'

export async function entzieheZugang(libraryId: string, email: string, entzogenVon: string): Promise<void> {
  const person = normalizeEmail(email)
  const mitglied = await getMember(libraryId, person)
  // Zuerst die Anfragen: Scheitert ein Schritt, steht das Mitglied noch in der Liste
  // und der Owner kann es erneut entfernen.
  const anfragen = await entzieheZugriffsanfragen(libraryId, person, normalizeEmail(entzogenVon))
  await loescheZuordnungen(libraryId, person)
  await removeMember(libraryId, person)
  invalidateAccessCheckCache(libraryId, person)
  invalidateLibraryContextCache(libraryId)
  // `nurEreignis`: steht im Protokoll, erscheint aber in keiner Liste fuer Mitglieder.
  await protokolliereAktion({
    werkzeug: 'app', kanal: 'app', libraryId, akteur: normalizeEmail(entzogenVon), status: 'ok', nurEreignis: true,
    begruendung: 'Zugang in der Oberfläche entzogen',
    ergebnis: { zugangEntzogen: person, rolle: mitglied?.role ?? null, anfragen },
  })
}
