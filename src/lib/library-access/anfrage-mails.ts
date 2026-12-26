/**
 * Mails rund um eine Zugriffsanfrage (Teil C, Owner 25.12.2026).
 *
 * Neue Anfrage: Owner, Moderation UND alle aktiven Co-Creators — jede Person
 * bekommt eine eigene Mail, niemand sieht die Adressen der anderen.
 * Entscheidung: Die anfragende Person erfaehrt sie; hat jemand anderes als der
 * Owner entschieden, bekommt auch der Owner eine Mail („wir suchen nur
 * Widerstaende“: keine Zustimmung noetig, er kann den Zugang entziehen).
 */

import { normalizeEmail } from '@/lib/auth/user-email'
import { listMembers } from '@/lib/repositories/library-members-repo'
import { appAdresse, sendeLibraryMail } from '@/lib/services/library-mails'
import { LibraryService } from '@/lib/services/library-service'
import { MailjetService } from '@/lib/services/mailjet-service'
import type { Library } from '@/types/library'
import type { LibraryAccessRequest } from '@/types/library-access'

const nameVon = (library: Library): string => library.config?.publicPublishing?.publicName || library.label

export interface Entscheidende {
  owner: string | null
  andere: string[]
}

/** Alle, die ueber Anfragen dieser Library entscheiden; jede Adresse genau einmal. */
export async function entscheidendeVon(libraryId: string): Promise<Entscheidende> {
  const gefunden = await LibraryService.getInstance().findOwnerEmailForLibraryId(libraryId)
  if (!gefunden) console.error('[access-request] Owner nicht gefunden, keine Mail an den Owner:', { libraryId })
  const owner = gefunden ? normalizeEmail(gefunden) : null
  const mitglieder = (await listMembers(libraryId))
    .filter((m) => m.status === 'active' && (m.role === 'moderator' || m.role === 'co-creator'))
    .map((m) => normalizeEmail(m.userEmail))
  return { owner, andere: [...new Set(mitglieder)].filter((email) => email !== owner) }
}

export async function meldeNeueAnfrage(library: Library, person: { email: string; name: string }): Promise<void> {
  await MailjetService.sendAccessRequestConfirmation(person.email, person.name, nameVon(library))
  const { owner, andere } = await entscheidendeVon(library.id)
  for (const an of owner ? [owner, ...andere] : andere) {
    await MailjetService.sendAccessRequestNotificationToAdmin(an, an.split('@')[0], person.email, person.name, nameVon(library), library.id)
  }
}

export async function meldeEntscheidung(
  library: Library, anfrage: LibraryAccessRequest, status: 'approved' | 'rejected', entschiedenVon: string,
): Promise<void> {
  const name = nameVon(library)
  if (status === 'approved') {
    await MailjetService.sendAccessApprovedEmail(anfrage.userEmail, anfrage.userName, name, library.config?.publicPublishing?.slugName ?? '')
  } else {
    await MailjetService.sendAccessRejectedEmail(anfrage.userEmail, anfrage.userName, name)
  }
  const { owner } = await entscheidendeVon(library.id)
  if (!owner || owner === normalizeEmail(entschiedenVon)) return
  const person = anfrage.userName === anfrage.userEmail ? anfrage.userEmail : `${anfrage.userName} (${anfrage.userEmail})`
  await sendeLibraryMail({
    art: 'access-decision-owner',
    an: owner,
    betreff: status === 'approved' ? `Neuer Zugang zu „${name}“` : `Anfrage für „${name}“ abgelehnt`,
    absaetze: status === 'approved'
      ? [
          `${entschiedenVon} hat ${person} in „${name}“ hereingelassen. Die Person kann jetzt lesen, mehr nicht.`,
          'Sie müssen nichts tun. Wenn Sie nicht einverstanden sind, können Sie den Zugang jederzeit entziehen.',
        ]
      : [`${entschiedenVon} hat die Anfrage von ${person} für „${name}“ abgelehnt.`, 'Sie müssen nichts tun.'],
    links: [{
      text: status === 'approved' ? 'Zugang ansehen oder entziehen' : 'Anfragen ansehen',
      url: appAdresse(`/settings/public/access-requests?library=${encodeURIComponent(library.id)}`),
    }],
    kontext: { libraryId: library.id, requestId: anfrage.id, entschiedenVon, status },
  })
}
