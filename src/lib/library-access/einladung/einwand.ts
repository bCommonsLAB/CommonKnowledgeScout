/**
 * Einwand gegen eine Einladung (Owner 26.12.2026): eine kurze Begruendung an die
 * einladende Person und den Owner. Er sperrt nichts von selbst. Aeussern kann
 * ihn nur, wer zum Kreis gehoert, und nur einmal: sobald die Einladung unter „Wer
 * ist dabei?“ steht, nach der Annahme nur noch, wer informiert wurde.
 */

import 'server-only'
import { normalizeEmail } from '@/lib/auth/user-email'
import { nameAusClerk, verlangeClerkNamen, type ClerkNamensNutzer } from '@/lib/library-access/mitglieder-fuer-begleitung'
import { findeEinladung, fuegeEinwandHinzu, type EinladungsSatz } from '@/lib/repositories/library-einladungen-repo'
import { LibraryService } from '@/lib/services/library-service'
import { MAX_EINWAND, type EinwandAnsicht } from '@/types/library-einladung'
import { EinladungFehler } from './fehler'
import { meldeEinwand, type MailPerson } from './mails'
import { verlangeEinladeRecht } from './recht'

const NICHT_MEHR = 'Diese Einladung gibt es nicht mehr. Vielleicht wurde sie zurückgezogen.'

async function ladeFuerEinwand(libraryId: string, einladungId: string, email: string): Promise<{ satz: EinladungsSatz; libraryName: string }> {
  // Der Kreis (Owner, Co-Creators, Moderation) ist genau, wer einladen darf.
  await verlangeEinladeRecht(libraryId, email)
  const satz = await findeEinladung(libraryId, einladungId)
  if (!satz || satz.status === 'beendet') throw new EinladungFehler(NICHT_MEHR, 404)
  const ich = normalizeEmail(email)
  if (satz.eingeladenVon === ich || satz.email === ich) throw new EinladungFehler('Gegen die eigene Einladung gibt es keinen Einwand.', 403)
  if (satz.status !== 'offen' && !(satz.informiert ?? []).some((i) => i.email === ich)) {
    throw new EinladungFehler('Einen Einwand äußern kann nur, wer über diese Einladung informiert wurde.', 403)
  }
  const library = await LibraryService.getInstance().getLibraryById(libraryId)
  if (!library) throw new EinladungFehler('Bibliothek nicht gefunden', 404)
  return { satz, libraryName: library.config?.publicPublishing?.publicName || library.label }
}

export async function einwandAnsicht(libraryId: string, einladungId: string, email: string): Promise<EinwandAnsicht> {
  const { satz, libraryName } = await ladeFuerEinwand(libraryId, einladungId, email)
  const namen = await verlangeClerkNamen([satz.email, satz.eingeladenVon])
  return {
    libraryName,
    eingeladenVon: namen.get(satz.eingeladenVon) ?? null,
    eingeladen: namen.get(satz.email) ?? satz.eingeladenAls ?? null,
    rolle: satz.rolle,
    nachricht: satz.nachricht ?? null,
    schonGeaeussert: (satz.einwaende ?? []).some((e) => e.von === normalizeEmail(email)),
  }
}

export async function aeussereEinwand(args: { libraryId: string; einladungId: string; person: MailPerson; grund: unknown }): Promise<{ mailVersendet: boolean }> {
  const { libraryId, einladungId } = args
  const person = { ...args.person, email: normalizeEmail(args.person.email) }
  const grund = typeof args.grund === 'string' ? args.grund.trim() : ''
  if (!grund) throw new EinladungFehler('Bitte kurz begründen, was dagegen spricht.', 400)
  if (grund.length > MAX_EINWAND) throw new EinladungFehler(`Bitte höchstens ${MAX_EINWAND} Zeichen.`, 400)
  const { satz, libraryName } = await ladeFuerEinwand(libraryId, einladungId, person.email)
  const owner = await LibraryService.getInstance().findOwnerEmailForLibraryId(libraryId)
  if (!owner) throw new Error(`Owner der Library ${libraryId} nicht gefunden — Einwand nicht gespeichert`)
  const namen = await verlangeClerkNamen([satz.email, satz.eingeladenVon])
  if (!(await fuegeEinwandHinzu(satz, { von: person.email, grund, zeit: new Date() }))) {
    throw new EinladungFehler('Sie haben Ihren Einwand schon geäußert, oder die Einladung wurde gerade zurückgezogen.', 409)
  }
  const mailVersendet = await meldeEinwand({
    libraryId, libraryName, rolle: satz.rolle,
    einladend: { email: satz.eingeladenVon, name: namen.get(satz.eingeladenVon) ?? null },
    eingeladen: { email: satz.email, name: namen.get(satz.email) ?? satz.eingeladenAls ?? null },
  }, { von: person, grund }, normalizeEmail(owner))
  return { mailVersendet }
}

/** Anmeldung zu Name und Adresse, wie Mails und Pruefungen sie brauchen. */
export const mailPersonAus = (user: ClerkNamensNutzer | null, email: string): MailPerson => ({ email, name: (user && nameAusClerk(user)) || null })
