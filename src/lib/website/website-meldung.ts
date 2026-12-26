/**
 * Mail an den Owner, wenn jemand anderes eine Website-Seite fuer Fremde sichtbar
 * macht oder ihren oeffentlichen Teil aendert (Owner 25.12.2026, Teil B).
 *
 * Verglichen wird die Fassung, die Fremde bekommen (`oeffentlicherTeil`):
 * Aenderungen nur an geschuetzten Abschnitten melden nichts. Gebuendelt: Die
 * erste Aenderung oeffnet eine Frist von zehn Minuten, danach geht EINE Mail mit
 * allem raus. Der Worker schickt nach, was ein Neustart liegen liess.
 * Wirft nie: Die Aenderung ist schon geschehen, der Fehler wird laut geloggt.
 */

import 'server-only'
import type { Library } from '@/types/library'
import { brauchtMongoForm } from '@/lib/db/umsetzung'
import { normalizeEmail } from '@/lib/auth/user-email'
import { publicationStatusAus } from '@/lib/repositories/chunk-publication-status'
import { merkeWebsiteMeldung, nimmFaelligeWebsiteMeldung, type WebsiteMeldung } from '@/lib/repositories/website-meldungen-repo'
import { LibraryService } from '@/lib/services/library-service'
import { appAdresse, sendeLibraryMail } from '@/lib/services/library-mails'
import { oeffentlicherTeil } from './besucher-seite'
import { istWebsiteSeite, websiteFuerFremdeOffen } from './link-sicht'

type Felder = Record<string, unknown>

export const BUENDEL_MS = 10 * 60_000
const MAX_VERSUCHE = 3

const grund = (error: unknown): string => (error instanceof Error ? error.message : String(error))
let naechsterLauf = 0

function planeVersand(): void {
  // Der Timer haelt den Prozess nicht am Leben; nach einem Neustart uebernimmt der Worker.
  setTimeout(() => void sendeFaelligeWebsiteMeldungen(), BUENDEL_MS + 1000).unref?.()
}

/** Merkt eine Aenderung; der Owner selbst bekommt nie eine Mail ueber die eigene. */
export async function meldeWebsiteAenderung(libraryId: string, akteur: string, was: string): Promise<void> {
  try {
    if (!brauchtMongoForm()) return
    const owner = await LibraryService.getInstance().findOwnerEmailForLibraryId(libraryId)
    if (!owner) throw new Error('Owner nicht gefunden')
    if (normalizeEmail(owner) === normalizeEmail(akteur)) return
    const jetzt = Date.now()
    await merkeWebsiteMeldung(
      { libraryId, akteur: normalizeEmail(akteur) }, [{ was, am: new Date(jetzt).toISOString() }], new Date(jetzt + BUENDEL_MS),
    )
    planeVersand()
  } catch (error) {
    console.error('[website-meldung] Aenderung nicht gemerkt:', { libraryId, fehler: grund(error) })
  }
}

/** Eine Seite wurde gespeichert oder veroeffentlicht: melden, wenn Fremde jetzt etwas anderes sehen. */
export async function meldeSeitenAenderung(args: {
  library: Library
  akteur: string
  name: string
  /** `null`: gab es noch nicht. */
  vorher: Felder | null | undefined
  nachher: Felder
  /** Nur bei einer Hand-Korrektur dieser Sprachfassung. */
  sprache?: string
}): Promise<void> {
  const pub = args.library.config?.publicPublishing
  if (!istWebsiteSeite(args.nachher) || !websiteFuerFremdeOffen(pub)) return
  const teil = (doc: Felder | null | undefined): string | null =>
    doc && istWebsiteSeite(doc) && publicationStatusAus(doc) !== 'draft' ? oeffentlicherTeil(doc, pub?.isPublic !== true, args.sprache) : null
  const neu = teil(args.nachher)
  const alt = teil(args.vorher)
  if (neu === null || neu === alt) return
  const titel = typeof args.nachher.title === 'string' && args.nachher.title.trim() ? args.nachher.title.trim() : args.name
  await meldeWebsiteAenderung(args.library.id, args.akteur, alt === null ? `Seite „${titel}“ ist neu sichtbar` : `Seite „${titel}“ geändert${args.sprache ? ` (Sprache ${args.sprache})` : ''}`)
}

async function sende(meldung: WebsiteMeldung): Promise<boolean> {
  const service = LibraryService.getInstance()
  const [owner, library] = await Promise.all([service.findOwnerEmailForLibraryId(meldung.libraryId), service.getLibraryById(meldung.libraryId)])
  if (!owner || !library) throw new Error(`Owner oder Library ${meldung.libraryId} nicht gefunden`)
  const pub = library.config?.publicPublishing
  const name = pub?.publicName || library.label
  return sendeLibraryMail({
    art: 'website-geaendert',
    an: owner,
    betreff: `Website von „${name}“: Änderung, die Fremde sehen`,
    absaetze: [
      `${meldung.akteur} hat an der Website von „${name}“ etwas geändert, das auch Personen ohne Zugang sehen:`,
      [...new Set(meldung.eintraege.map((e) => e.was))].map((was) => `– ${was}`).join('\n'),
      'Sie müssen nichts tun. Wenn Sie das nicht möchten, können Sie die Website jederzeit abschalten.',
    ],
    links: [
      ...(pub?.slugName ? [{ text: 'Website ansehen', url: appAdresse(`/explore/${encodeURIComponent(pub.slugName)}`) }] : []),
      { text: 'Website abschalten', url: appAdresse(`/settings/website?library=${encodeURIComponent(meldung.libraryId)}`) },
    ],
    kontext: { libraryId: meldung.libraryId, akteur: meldung.akteur },
  })
}

/** Schickt alles Faellige; ein gescheiterter Versand wird bis zu dreimal wiederholt. */
export async function sendeFaelligeWebsiteMeldungen(jetzt: Date = new Date()): Promise<number> {
  let gesendet = 0
  try {
    if (!brauchtMongoForm()) return 0
    for (let m = await nimmFaelligeWebsiteMeldung(jetzt); m; m = await nimmFaelligeWebsiteMeldung(jetzt)) {
      const meldung = m
      const ok = await sende(meldung).catch((error: unknown) => {
        console.error('[website-meldung] Versand gescheitert:', { libraryId: meldung.libraryId, fehler: grund(error) })
        return false
      })
      if (ok) gesendet += 1
      else if (meldung.versuche + 1 < MAX_VERSUCHE) {
        await merkeWebsiteMeldung({ libraryId: meldung.libraryId, akteur: meldung.akteur }, meldung.eintraege, new Date(jetzt.getTime() + BUENDEL_MS), meldung.versuche + 1)
      } else {
        console.error('[website-meldung] Nach drei Versuchen aufgegeben:', { libraryId: meldung.libraryId, eintraege: meldung.eintraege.length })
      }
    }
  } catch (error) {
    console.error('[website-meldung] Faellige Meldungen nicht lesbar:', grund(error))
  }
  return gesendet
}

/** Fuer den Worker-Takt: hoechstens einmal je Minute nachsehen. */
export function sendeWebsiteMeldungenBeiBedarf(): void {
  if (Date.now() < naechsterLauf) return
  naechsterLauf = Date.now() + 60_000
  void sendeFaelligeWebsiteMeldungen()
}
