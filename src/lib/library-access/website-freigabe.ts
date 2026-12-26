/**
 * Website eines Raums freigeben (Teil B, Owner 25.12.2026): Owner UND
 * Co-Creators setzen `siteEnabled`, `siteLinkVisible` und eine noch leere Adresse
 * (`slugName`). Eine bestehende Adresse aendert nur der Owner; alles Uebrige an
 * `publicPublishing` (isPublic, Passwort, Startseite …) kennt dieser Weg nicht.
 *
 * EIN Schreibweg fuer App (`/api/libraries/[id]/website-freigabe`) und Bruecke
 * (`veroeffentlichung_setzen`). Gespeichert wird im Dokument des Owners; wird die
 * Website dadurch fuer Fremde sichtbar, bekommt der Owner eine Mail.
 */

import 'server-only'
import type { Library } from '@/types/library'
import { invalidateLibraryContextCache } from '@/lib/chat/loader'
import { libraryDateiNachSpeichern } from '@/lib/library/library-datei-nachziehen'
import { canReadLibrary, isCoCreatorOrOwner, isLibraryOwner } from '@/lib/repositories/library-members-repo'
import { LibraryService } from '@/lib/services/library-service'
import { mergePublicPublishing, SLUG_RE, type PublicPublishing } from '@/lib/services/public-publishing-validation'
import { linkSichtText, linkSichtWirkung, websiteFuerFremdeOffen } from '@/lib/website/link-sicht'
import { meldeWebsiteAenderung } from '@/lib/website/website-meldung'

/** Die Felder, die auch Co-Creators setzen; jedes andere Feld lehnt der Weg laut ab. */
export const FREIGABE_FELDER = ['siteEnabled', 'siteLinkVisible', 'slugName'] as const
export type FreigabeFeld = (typeof FREIGABE_FELDER)[number]

export interface WebsiteFreigabeEingabe {
  siteEnabled?: boolean
  siteLinkVisible?: boolean
  slugName?: string
}

export interface WebsiteFreigabeStand {
  slugName: string | null
  siteEnabled: boolean
  siteLinkVisible: boolean
  isPublic: boolean
  /** Darf diese Person die Adresse (noch) setzen? Co-Creators nur, solange sie leer ist. */
  darfAdresse: boolean
  wirkung: string
  fuerFremdeSichtbar: boolean
}

export class WebsiteFreigabeFehler extends Error {
  constructor(message: string, readonly status: 400 | 403 | 404 | 409) {
    super(message)
    this.name = 'WebsiteFreigabeFehler'
  }
}

/** Prueft den Rumpf der Anfrage Feld fuer Feld; Unbekanntes ist ein Fehler, kein stilles Weglassen. */
export function pruefeFreigabeEingabe(roh: unknown): WebsiteFreigabeEingabe {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) throw new WebsiteFreigabeFehler('Angaben zur Website fehlen', 400)
  const eingabe = roh as Record<string, unknown>
  const fremd = Object.keys(eingabe).filter((k) => !(FREIGABE_FELDER as readonly string[]).includes(k))
  if (fremd.length > 0) throw new WebsiteFreigabeFehler(`Das ändert nur der Owner: ${fremd.join(', ')} — nichts gespeichert.`, 403)
  for (const feld of ['siteEnabled', 'siteLinkVisible'] as const) {
    if (eingabe[feld] !== undefined && typeof eingabe[feld] !== 'boolean') throw new WebsiteFreigabeFehler(`${feld} muss true oder false sein`, 400)
  }
  if (eingabe.slugName !== undefined && typeof eingabe.slugName !== 'string') throw new WebsiteFreigabeFehler('slugName muss ein Text sein', 400)
  return eingabe
}

/** Library aus dem Dokument des Owners; 404 fuer Fremde, 403 fuer alle, die nur lesen. */
async function ladeZiel(userEmail: string, libraryId: string): Promise<{ library: Library; ownerEmail: string; istOwner: boolean }> {
  if (!(await isCoCreatorOrOwner(libraryId, userEmail))) {
    if (await canReadLibrary(libraryId, userEmail)) throw new WebsiteFreigabeFehler('Die Website freigeben dürfen nur Owner und Co-Creators dieser Library.', 403)
    throw new WebsiteFreigabeFehler('Bibliothek nicht gefunden', 404)
  }
  const service = LibraryService.getInstance()
  const istOwner = await isLibraryOwner(libraryId, userEmail)
  const ownerEmail = istOwner ? userEmail : await service.findOwnerEmailForLibraryId(libraryId)
  const library = ownerEmail ? (await service.getUserLibraries(ownerEmail)).find((l) => l.id === libraryId) : undefined
  if (!ownerEmail || !library) throw new Error(`Library ${libraryId} im Dokument des Owners nicht gefunden — nichts gespeichert`)
  return { library, ownerEmail, istOwner }
}

function stand(pub: PublicPublishing | undefined, istOwner: boolean): WebsiteFreigabeStand {
  const slugName = pub?.slugName?.trim() || null
  return {
    slugName,
    siteEnabled: pub?.siteEnabled === true,
    siteLinkVisible: pub?.siteLinkVisible === true,
    isPublic: pub?.isPublic === true,
    darfAdresse: istOwner || slugName === null,
    wirkung: linkSichtText(linkSichtWirkung(pub)),
    fuerFremdeSichtbar: websiteFuerFremdeOffen(pub),
  }
}

export async function ladeWebsiteFreigabe(userEmail: string, libraryId: string): Promise<WebsiteFreigabeStand> {
  const { library, istOwner } = await ladeZiel(userEmail, libraryId)
  return stand(library.config?.publicPublishing, istOwner)
}

async function pruefeAdresse(slug: string, alt: string | null, istOwner: boolean, libraryId: string): Promise<void> {
  if (alt !== null && !istOwner) throw new WebsiteFreigabeFehler('Eine bestehende Adresse ändert nur der Owner — nichts gespeichert.', 403)
  if (slug.length < 3 || slug.length > 50 || !SLUG_RE.test(slug)) {
    throw new WebsiteFreigabeFehler('Die Adresse braucht 3 bis 50 Zeichen: nur Kleinbuchstaben, Zahlen und Bindestriche', 400)
  }
  // Ueber alle Libraries, auch nicht oeffentliche: Zwei Raeume duerfen sich keine Adresse teilen.
  const andere = (await LibraryService.getInstance().findeAdressSlugBelegung(slug)).filter((l) => l.id !== libraryId)
  if (andere.length > 0) throw new WebsiteFreigabeFehler('Diese Adresse ist bereits vergeben', 409)
}

export async function setzeWebsiteFreigabe(args: {
  userEmail: string
  libraryId: string
  eingabe: WebsiteFreigabeEingabe
}): Promise<{ stand: WebsiteFreigabeStand; geaendert: FreigabeFeld[]; publicPublishing: PublicPublishing; libraryDatei: unknown }> {
  const { userEmail, libraryId, eingabe } = args
  const { library, ownerEmail, istOwner } = await ladeZiel(userEmail, libraryId)
  const alt = library.config?.publicPublishing
  const altSlug = alt?.slugName?.trim() || null
  const slugName = eingabe.slugName?.trim() || undefined
  if (eingabe.slugName !== undefined && !slugName && altSlug) throw new WebsiteFreigabeFehler('Eine bestehende Adresse lässt sich hier nicht löschen', istOwner ? 400 : 403)
  if (slugName && slugName !== altSlug) await pruefeAdresse(slugName, altSlug, istOwner, libraryId)

  const neu = mergePublicPublishing(alt, { siteEnabled: eingabe.siteEnabled, siteLinkVisible: eingabe.siteLinkVisible, slugName }, library.label)
  const geaendert = FREIGABE_FELDER.filter((f) => (alt?.[f] || false) !== (neu[f] || false))
  if (geaendert.length === 0) return { stand: stand(alt, istOwner), geaendert, publicPublishing: neu, libraryDatei: null }
  if (!neu.slugName && neu.siteEnabled) throw new WebsiteFreigabeFehler('Bitte zuerst eine Adresse für die Website festlegen', 400)

  const ok = await LibraryService.getInstance().updateLibrary(ownerEmail, { ...library, config: { ...library.config, publicPublishing: neu } })
  if (!ok) throw new Error('Library konnte nicht gespeichert werden')
  invalidateLibraryContextCache(libraryId)
  if (websiteFuerFremdeOffen(neu) && !websiteFuerFremdeOffen(alt)) {
    await meldeWebsiteAenderung(libraryId, userEmail, 'Die Website ist jetzt für Fremde sichtbar')
  }
  return { stand: stand(neu, istOwner), geaendert, publicPublishing: neu, libraryDatei: await libraryDateiNachSpeichern(ownerEmail, libraryId) }
}
