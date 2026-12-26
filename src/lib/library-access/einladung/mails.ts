/**
 * Mails rund um Einladungen. Jede Mail hat genau EINEN Empfaenger; niemand
 * sieht die Adressen der anderen. Nur der Owner bekommt zur handelnden Person
 * auch die Adresse (er sieht sie in den Einstellungen ohnehin).
 */

import { appAdresse, sendeLibraryMail } from '@/lib/services/library-mails'
import type { EinladeRolle, InformiertePerson } from '@/types/library-einladung'
import type { KreisPerson } from './kreis'
import { OHNE_NAMEN, rolleAls, rolleDarf } from './texte'

export interface MailPerson {
  email: string
  name: string | null
}

export interface EinladungsMail {
  libraryId: string
  libraryName: string
  einladend: MailPerson
  eingeladen: MailPerson
  rolle: EinladeRolle
  nachricht?: string
}

export const EINLADUNGS_MAIL = 'library-einladung'

const nenne = (p: MailPerson, mitAdresse: boolean): string => {
  const name = p.name ?? OHNE_NAMEN
  return mitAdresse ? `${name} (${p.email})` : name
}
const zitat = (von: string, nachricht?: string): string[] => (nachricht ? [`Nachricht von ${von}:\n${nachricht}`] : [])

/** Die Einladung selbst; der Link nimmt sie nach der Anmeldung an. */
export function sendeEinladung(e: EinladungsMail, inviteToken: string): Promise<boolean> {
  const von = nenne(e.einladend, false)
  return sendeLibraryMail({
    art: EINLADUNGS_MAIL,
    an: e.eingeladen.email,
    betreff: `Einladung zu „${e.libraryName}“`,
    absaetze: [
      `${von} lädt Sie ${rolleAls(e.rolle)} zu „${e.libraryName}“ ein.`,
      rolleDarf(e.rolle),
      ...zitat(von, e.nachricht),
      'Wenn Sie nicht mitmachen möchten, müssen Sie nichts tun.',
    ],
    links: [{ text: 'Einladung annehmen', url: appAdresse(`/invite/${inviteToken}`) }],
    kontext: { libraryId: e.libraryId, rolle: e.rolle, einladend: e.einladend.email },
  })
}

/** Sagt dem Kreis Bescheid, je Person einzeln; Ergebnis je Person. */
export async function informiereKreis(e: EinladungsMail, einladungId: string, kreis: KreisPerson[]): Promise<InformiertePerson[]> {
  const url = appAdresse(`/einladung/einwand?library=${encodeURIComponent(e.libraryId)}&einladung=${encodeURIComponent(einladungId)}`)
  // Die eingeladene Person steht mit Adresse da: Ohne sie weiss der Kreis nicht, um wen es geht.
  const wen = e.eingeladen.name ? nenne(e.eingeladen, true) : e.eingeladen.email
  return Promise.all(kreis.map(async (person) => {
    const von = nenne(e.einladend, person.rolle === 'owner')
    const versendet = await sendeLibraryMail({
      art: 'library-einladung-info',
      an: person.email,
      betreff: `Neue Einladung zu „${e.libraryName}“`,
      absaetze: [
        `${von} hat ${wen} ${rolleAls(e.rolle)} zu „${e.libraryName}“ eingeladen.`,
        rolleDarf(e.rolle),
        ...zitat(nenne(e.einladend, false), e.nachricht),
        'Sie müssen nichts tun. Auf Zustimmung wird nicht gewartet, die Einladung ist schon verschickt. Haben Sie Bedenken, sagen Sie es: Ihr Einwand geht an die einladende Person und den Owner.',
      ],
      links: [{ text: 'Einwand äußern', url }],
      kontext: { libraryId: e.libraryId, einladungId, einladend: e.einladend.email },
    })
    return { email: person.email, versendet }
  }))
}

/** Ein Einwand geht an die einladende Person und den Owner, nie an die Person, die ihn aeussert. */
export async function meldeEinwand(e: EinladungsMail, einwand: { von: MailPerson; grund: string }, owner: string): Promise<boolean> {
  const an = [...new Set([owner, e.einladend.email])].filter((email) => email !== einwand.von.email)
  const wen = e.eingeladen.name ? nenne(e.eingeladen, true) : e.eingeladen.email
  const ergebnisse = await Promise.all(an.map((email) => sendeLibraryMail({
    art: 'library-einladung-einwand',
    an: email,
    betreff: `Einwand zu einer Einladung in „${e.libraryName}“`,
    absaetze: [
      `${nenne(einwand.von, email === owner)} hat einen Einwand gegen die Einladung von ${wen} ${rolleAls(e.rolle)}:\n${einwand.grund}`,
      email === owner
        ? 'Der Einwand sperrt nichts von selbst. Sprechen Sie miteinander. Wenn nötig, können Sie die Einladung zurückziehen oder die Person entfernen: Library öffnen, oben auf „Wer ist dabei?“.'
        : 'Der Einwand sperrt nichts von selbst. Sprechen Sie miteinander. Solange die Einladung offen ist, können Sie sie zurückziehen: Library öffnen, oben auf „Wer ist dabei?“.',
    ],
    links: [{ text: 'Library öffnen', url: appAdresse(`/library?activeLibraryId=${encodeURIComponent(e.libraryId)}`) }],
    kontext: { libraryId: e.libraryId, einwandVon: einwand.von.email },
  })))
  return ergebnisse.every(Boolean)
}
