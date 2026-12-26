/**
 * Mails rund um eine Library, die Owner und Mitgestaltende informieren
 * (Teile B und C, 25.12.2026). Eigene Datei neben `mailjet-service.ts`, das die
 * 200-Zeilen-Grenze schon ueberschreitet; versendet wird ueber denselben Weg
 * (`dispatchMail`, mit Pflicht-Protokoll). Jede Mail hat genau EINEN Empfaenger.
 */

import { dispatchMail } from '@/lib/services/mail-dispatch'

const html = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const appAdresse = (pfad: string): string => `${process.env.NEXT_PUBLIC_APP_URL || ''}${pfad}`

/** Absaetze und Links als Text- und HTML-Fassung; alles, was Menschen eingeben, wird maskiert. */
export async function sendeLibraryMail(args: {
  art: string
  an: string
  betreff: string
  absaetze: string[]
  links?: Array<{ text: string; url: string }>
  kontext: Record<string, unknown>
}): Promise<boolean> {
  const links = args.links ?? []
  return dispatchMail(
    args.art,
    {
      From: { Email: process.env.MAILJET_FROM_EMAIL, Name: process.env.MAILJET_FROM_NAME || 'KnowledgeScout' },
      To: [{ Email: args.an }],
      Subject: args.betreff.replace(/[\r\n]+/g, ' '),
      TextPart: [...args.absaetze, ...links.map((l) => `${l.text}: ${l.url}`)].join('\n\n'),
      HTMLPart: [
        ...args.absaetze.map((a) => `<p>${html(a).replace(/\n/g, '<br>')}</p>`),
        ...links.map((l) => `<p><a href="${html(l.url)}">${html(l.text)}</a></p>`),
      ].join('\n'),
    },
    args.kontext,
  )
}
