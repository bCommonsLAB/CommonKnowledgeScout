/**
 * Mail an den Owner, wenn jemand anderes eine Website-Seite fuer Fremde sichtbar
 * macht oder ihren oeffentlichen Teil aendert (Owner 25.12.2026, Teil B).
 *
 * Verglichen wird die Fassung, die Fremde bekommen (`oeffentlicherTeil`):
 * Aenderungen nur an geschuetzten Abschnitten melden nichts. Gebuendelt: Die
 * erste Aenderung oeffnet eine Frist von zehn Minuten, danach geht EINE Mail mit
 * allem raus (gemeinsame Sammelstelle `sammelmeldungen`, uebersteht Neustarts).
 * Wirft nie: Die Aenderung ist schon geschehen, der Fehler wird laut geloggt.
 */

import 'server-only'
import type { Library } from '@/types/library'
import { brauchtMongoForm } from '@/lib/db/umsetzung'
import { normalizeEmail } from '@/lib/auth/user-email'
import { publicationStatusAus } from '@/lib/repositories/chunk-publication-status'
import { mailSchonGesendet } from '@/lib/repositories/mail-log-repo'
import { merkeSammelmeldung, type Sammelmeldung } from '@/lib/repositories/sammelmeldungen-repo'
import { uebernimmAlteWebsiteMeldungen } from '@/lib/repositories/website-meldungen-alt-repo'
import { sendeFaellige } from '@/lib/sammelmeldungen/versand'
import { LibraryService } from '@/lib/services/library-service'
import { appAdresse, sendeLibraryMail } from '@/lib/services/library-mails'
import { oeffentlicherTeil } from './besucher-seite'
import { istWebsiteSeite, websiteFuerFremdeOffen } from './link-sicht'

type Felder = Record<string, unknown>

const MAIL_ART = 'website-geaendert'
export const BUENDEL_MS = 10 * 60_000

interface Eintrag {
  akteur: string
  /** Klartext fuer die Mail, z. B. `Seite „Start“ geändert`. */
  was: string
  am: string
}

const grund = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/** Merkt eine Aenderung; der Owner selbst bekommt nie eine Mail ueber die eigene. */
export async function meldeWebsiteAenderung(libraryId: string, akteur: string, was: string): Promise<void> {
  try {
    if (!brauchtMongoForm()) return
    const owner = await LibraryService.getInstance().findOwnerEmailForLibraryId(libraryId)
    if (!owner) throw new Error('Owner nicht gefunden')
    if (normalizeEmail(owner) === normalizeEmail(akteur)) return
    const jetzt = Date.now()
    const von = normalizeEmail(akteur)
    await merkeSammelmeldung({
      art: 'website', libraryId, zusatz: von, faelligAb: new Date(jetzt + BUENDEL_MS),
      eintrag: { akteur: von, was, am: new Date(jetzt).toISOString() } satisfies Eintrag,
    })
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

async function sende(meldung: Sammelmeldung<Eintrag>): Promise<boolean> {
  // Ein Fenster gehoert zu genau einer handelnden Person.
  const { akteur } = meldung.eintraege[0]
  const service = LibraryService.getInstance()
  const [owner, library] = await Promise.all([service.findOwnerEmailForLibraryId(meldung.libraryId), service.getLibraryById(meldung.libraryId)])
  if (!owner || !library) throw new Error(`Owner oder Library ${meldung.libraryId} nicht gefunden`)
  const pub = library.config?.publicPublishing
  const name = pub?.publicName || library.label
  // Brach ein Versuch nach der Mail ab, weiss es das Mail-Protokoll.
  if (await mailSchonGesendet(MAIL_ART, 'mailSchluessel', meldung._id)) return true
  return sendeLibraryMail({
    art: MAIL_ART,
    an: owner,
    betreff: `Website von „${name}“: Änderung, die Fremde sehen`,
    absaetze: [
      `${akteur} hat an der Website von „${name}“ etwas geändert, das auch Personen ohne Zugang sehen:`,
      [...new Set(meldung.eintraege.map((e) => e.was))].map((was) => `– ${was}`).join('\n'),
      'Sie müssen nichts tun. Wenn Sie das nicht möchten, können Sie die Website jederzeit abschalten.',
    ],
    links: [
      ...(pub?.slugName ? [{ text: 'Website ansehen', url: appAdresse(`/explore/${encodeURIComponent(pub.slugName)}`) }] : []),
      { text: 'Website abschalten', url: appAdresse(`/settings/website?library=${encodeURIComponent(meldung.libraryId)}`) },
    ],
    kontext: { libraryId: meldung.libraryId, akteur, mailSchluessel: meldung._id },
  })
}

/** Schickt alles Faellige; Wiederholung und Aufgeben regelt die gemeinsame Sammelstelle. */
export async function sendeFaelligeWebsiteMeldungen(jetzt: Date = new Date()): Promise<number> {
  await uebernimmAlteWebsiteMeldungen()
  return sendeFaellige<Eintrag>('website', async (m) => ((await sende(m)) ? 'gesendet' : 'gescheitert'), jetzt)
}
