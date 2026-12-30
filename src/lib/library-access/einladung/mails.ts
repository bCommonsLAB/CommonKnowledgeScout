/**
 * Mails rund um Einladungen. Jede Mail hat genau EINEN Empfaenger; niemand
 * sieht die Adressen der anderen. Nur der Owner bekommt zur handelnden Person
 * auch die Adresse (er sieht sie in den Einstellungen ohnehin).
 */

import { appAdresse, sendeLibraryMail } from '@/lib/services/library-mails'
import type { EinladeRolle } from '@/types/library-einladung'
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
  feldpflege?: boolean
  nachricht?: string
}

export const EINLADUNGS_MAIL = 'library-einladung'
export const INFO_MAIL = 'library-einladung-info'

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
      rolleDarf(e.rolle, e.feldpflege),
      ...zitat(von, e.nachricht),
      'Wenn Sie nicht mitmachen möchten, müssen Sie nichts tun.',
    ],
    links: [{ text: 'Einladung annehmen', url: appAdresse(`/invite/${inviteToken}`) }],
    kontext: { libraryId: e.libraryId, rolle: e.rolle, einladend: e.einladend.email },
  })
}

export interface InfoZeile {
  id: string
  einladend: MailPerson
  eingeladen: MailPerson
  rolle: EinladeRolle
  feldpflege?: boolean
  nachricht?: string
}

/** Die eingeladene Person steht mit Adresse da: Ohne sie weiss der Kreis nicht, um wen es geht. */
const nenneEingeladen = (p: MailPerson): string => (p.name ? nenne(p, true) : p.email)

/** EINE Mail mit allen Einladungen des Fensters; je Einladung ein eigener Knopf fuer den Einwand. */
export function sendeSammelInfo(e: {
  an: string
  istOwner: boolean
  libraryId: string
  libraryName: string
  /** Macht den Versand im Mail-Protokoll wiederauffindbar, damit nichts doppelt hinausgeht. */
  mailSchluessel: string
  einladungen: InfoZeile[]
}): Promise<boolean> {
  const eine = e.einladungen.length === 1
  return sendeLibraryMail({
    art: INFO_MAIL,
    an: e.an,
    betreff: eine ? `Neue Einladung zu „${e.libraryName}“` : `${e.einladungen.length} neue Einladungen zu „${e.libraryName}“`,
    absaetze: [
      ...(eine ? [] : [`Zu „${e.libraryName}“ wurden ${e.einladungen.length} Personen eingeladen:`]),
      ...e.einladungen.map((z) => [
        `${nenne(z.einladend, e.istOwner)} hat ${nenneEingeladen(z.eingeladen)} ${rolleAls(z.rolle)}${eine ? ` zu „${e.libraryName}“` : ''} eingeladen.`,
        ...zitat(nenne(z.einladend, false), z.nachricht),
      ].join('\n')),
      ...[...new Set(e.einladungen.map((z) => rolleDarf(z.rolle, z.feldpflege)))],
      'Sie müssen nichts tun. Auf Zustimmung wird nicht gewartet, die Einladungen sind schon verschickt. Haben Sie Bedenken, sagen Sie es: Ihr Einwand geht an die einladende Person und den Owner.',
    ],
    links: e.einladungen.map((z) => ({
      text: eine ? 'Einwand äußern' : `Einwand äußern zu ${z.eingeladen.name ?? z.eingeladen.email}`,
      url: appAdresse(`/einladung/einwand?library=${encodeURIComponent(e.libraryId)}&einladung=${encodeURIComponent(z.id)}`),
    })),
    kontext: { libraryId: e.libraryId, einladungen: e.einladungen.map((z) => z.id), mailSchluessel: e.mailSchluessel },
  })
}

/** Ein Einwand geht an die einladende Person und den Owner, nie an die Person, die ihn aeussert. */
export async function meldeEinwand(e: EinladungsMail, einwand: { von: MailPerson; grund: string }, owner: string): Promise<boolean> {
  const an = [...new Set([owner, e.einladend.email])].filter((email) => email !== einwand.von.email)
  const wen = nenneEingeladen(e.eingeladen)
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
