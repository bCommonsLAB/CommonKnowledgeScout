/**
 * Nachrichten rund um Gast-Libraries (ADR 0017). Der Gastgeber erfaehrt, was in
 * seinem Speicher und damit in seinem Namen geschieht; er stimmt nicht zu,
 * sondern kann beenden. Vorgemerkt wird VOR dem Ereignis: Laesst es sich nicht
 * vormerken, geschieht es nicht. Beim Versand wird neu geprueft, ob es noch gilt.
 */

import 'server-only'
import { verlangeClerkNamen } from '@/lib/library-access/mitglieder-fuer-begleitung'
import { ladeGastVermerk, type GastVermerk } from '@/lib/repositories/gast-speicher-repo'
import { mailSchonGesendet } from '@/lib/repositories/mail-log-repo'
import { merkeSammelmeldung, type Sammelmeldung } from '@/lib/repositories/sammelmeldungen-repo'
import { sendeFaellige, type SammelErgebnis } from '@/lib/sammelmeldungen/versand'
import { LibraryService } from '@/lib/services/library-service'
import { sendeLibraryMail } from '@/lib/services/library-mails'
import { websiteFuerFremdeOffen } from '@/lib/website/link-sicht'
import type { EinladeRolle } from '@/types/library-einladung'
import type { Library } from '@/types/library'
import { baueGastMail } from './mail-texte'
import { gastZugang } from './zugang'

const MAIL_ART = 'gast-library'
const EINLADUNGEN_SAMMELN_MS = 60 * 60_000
/** So lange darf zwischen Vormerken und Speichern der neuen Library liegen. */
const ANLEGEN_DAUERT_MS = 5 * 60_000

export type GastEreignis =
  | { was: 'angelegt' | 'oeffentlich' | 'geloescht' | 'beendet' | 'erlaubt' }
  | { was: 'eingeladen'; rolle: EinladeRolle }

export type GastEintrag = GastEreignis & {
  gastgeber: string
  gast: string
  library: string
  ordner: string
  am: string
}

/** Koennen Personen ohne Einladung etwas aus dieser Library sehen? */
export function fuerFremdeSichtbar(library: Library | undefined): boolean {
  const pub = library?.config?.publicPublishing
  return (pub?.isPublic === true && Boolean(pub.slugName?.trim())) || websiteFuerFremdeOffen(pub)
}

export async function merkeGastEreignis(vermerk: GastVermerk, library: string, ereignis: GastEreignis): Promise<void> {
  const jetzt = new Date()
  await merkeSammelmeldung({
    art: 'gast', libraryId: vermerk._id, zusatz: ereignis.was,
    faelligAb: ereignis.was === 'eingeladen' ? new Date(jetzt.getTime() + EINLADUNGEN_SAMMELN_MS) : jetzt,
    eintrag: { ...ereignis, gastgeber: vermerk.gastgeberKonto, gast: vermerk.gast, library, ordner: vermerk.pfad, am: jetzt.toISOString() } satisfies GastEintrag,
  })
}

/** Vermerk, solange die Library wirklich beim Gastgeber liegt und dort arbeiten darf. */
async function aktiverVermerk(library: Library, owner: string): Promise<GastVermerk | null> {
  const zugang = await gastZugang(library, owner)
  return zugang.art === 'erlaubt' ? zugang.vermerk : null
}

/** Beim Speichern: Wird die Library fuer Fremde sichtbar, erfaehrt es der Gastgeber. */
export async function merkeWennOeffentlich(owner: string, neu: Library, alt: Library | undefined): Promise<void> {
  if (!fuerFremdeSichtbar(neu) || fuerFremdeSichtbar(alt)) return
  const vermerk = await aktiverVermerk(neu, owner)
  if (vermerk) await merkeGastEreignis(vermerk, neu.label, { was: 'oeffentlich' })
}

/** Beim Einladen: Weitere Personen arbeiten dann mit dem Speicherzugang des Gastgebers. */
export async function merkeGastEinladung(libraryId: string, rolle: EinladeRolle): Promise<void> {
  if (!(await ladeGastVermerk(libraryId))) return
  const service = LibraryService.getInstance()
  const [library, owner] = await Promise.all([service.getLibraryById(libraryId), service.findOwnerEmailForLibraryId(libraryId)])
  if (!library || !owner) throw new Error(`Library ${libraryId} oder ihr Owner nicht gefunden`)
  const vermerk = await aktiverVermerk(library, owner)
  if (vermerk) await merkeGastEreignis(vermerk, library.label, { was: 'eingeladen', rolle })
}

/** Gilt noch, was gemeldet werden soll? `warten`: Die neue Library ist vielleicht noch nicht gespeichert. */
async function giltNoch(m: Sammelmeldung<GastEintrag>, jetzt: Date): Promise<boolean | 'warten'> {
  const { was, am, gast } = m.eintraege[0]
  switch (was) {
    case 'geloescht':
    case 'beendet':
    case 'erlaubt':
      return true
    case 'angelegt':
    case 'eingeladen':
    case 'oeffentlich': {
      const library = await LibraryService.getInstance().getLibraryById(m.libraryId)
      if (!library) return was === 'angelegt' && jetzt.getTime() - new Date(am).getTime() < ANLEGEN_DAUERT_MS ? 'warten' : false
      if (was === 'angelegt') return true
      return Boolean(await aktiverVermerk(library, gast)) && (was !== 'oeffentlich' || fuerFremdeSichtbar(library))
    }
    default: {
      const unbekannt: never = was
      throw new Error(`Unbekanntes Gast-Ereignis: ${String(unbekannt)}`)
    }
  }
}

async function sende(m: Sammelmeldung<GastEintrag>, jetzt: Date): Promise<SammelErgebnis> {
  const gilt = await giltNoch(m, jetzt)
  if (gilt === 'warten') return { warten: 60_000 }
  if (!gilt) return 'nichts'
  // Brach ein Versuch nach der Mail ab, weiss es das Mail-Protokoll.
  if (await mailSchonGesendet(MAIL_ART, 'mailSchluessel', m._id)) return 'gesendet'
  const { gast, gastgeber } = m.eintraege[0]
  const namen = await verlangeClerkNamen([gast, gastgeber])
  const { anGast, ...mail } = baueGastMail(m.eintraege, { gast: namen.get(gast) ?? null, gastgeber: namen.get(gastgeber) ?? null })
  const gesendet = await sendeLibraryMail({ art: MAIL_ART, an: anGast ? gast : gastgeber, ...mail, kontext: { libraryId: m.libraryId, was: m.eintraege[0].was, mailSchluessel: m._id } })
  return gesendet ? 'gesendet' : 'gescheitert'
}

export function sendeFaelligeGastMeldungen(jetzt: Date = new Date()): Promise<number> {
  return sendeFaellige<GastEintrag>('gast', (m) => sende(m, jetzt), jetzt)
}
