/**
 * „Wer hat Zugriff?“ je Library: Rechte pruefen, Personen und letzten Stand
 * laden, Ansicht bauen. Fremde erfahren nichts (404), pruefen duerfen Owner und
 * Co-Creators (sonst 403).
 */

import 'server-only'
import { normalizeEmail } from '@/lib/auth/user-email'
import { eintraege, REIHENFOLGE, type Eintrag } from '@/lib/library-access/dabei'
import { EinladungFehler } from '@/lib/library-access/einladung/fehler'
import { verlangeClerkNamen } from '@/lib/library-access/mitglieder-fuer-begleitung'
import { canReadLibrary, isCoCreatorOrOwner } from '@/lib/repositories/library-members-repo'
import { ladeGastVermerk } from '@/lib/repositories/gast-speicher-repo'
import { ladeZugriffsstand, type Zugriffsstand } from '@/lib/repositories/library-zugriffsstand-repo'
import { LibraryService } from '@/lib/services/library-service'
import type { Library } from '@/types/library'
import type { ZugriffeAnsicht } from '@/types/library-zugriffe'
import { baueAnsicht } from './ansicht'
import { klaere, leseEingabe } from './klaeren'
import { AUF_RECHNER, liegtAufRechner, ortVon, pruefeZugriffe } from './pruefen'

interface Zugang { library: Library; owner: string; ich: string; sicht: 'voll' | 'einfach' }

async function verlangeZugang(libraryId: string, anfragend: string): Promise<Zugang> {
  const ich = normalizeEmail(anfragend)
  const voll = await isCoCreatorOrOwner(libraryId, ich)
  if (!voll && !(await canReadLibrary(libraryId, ich))) throw new EinladungFehler('Bibliothek nicht gefunden', 404)
  const service = LibraryService.getInstance()
  const [library, owner] = await Promise.all([service.getLibraryById(libraryId), service.findOwnerEmailForLibraryId(libraryId)])
  if (!library || !owner) throw new Error(`Library ${libraryId} oder ihr Owner nicht gefunden`)
  return { library, owner: normalizeEmail(owner), ich, sicht: voll ? 'voll' : 'einfach' }
}

export async function werHatZugriff(libraryId: string, anfragend: string): Promise<ZugriffeAnsicht> {
  return ansicht(await verlangeZugang(libraryId, anfragend))
}

export async function pruefeUndZeige(libraryId: string, anfragend: string): Promise<ZugriffeAnsicht> {
  const zugang = await verlangeZugang(libraryId, anfragend)
  if (zugang.sicht !== 'voll') throw new EinladungFehler('Prüfen können Owner und Co-Creators.', 403)
  if (!liegtAufRechner(zugang.library)) await pruefeZugriffe(zugang.library, zugang.owner)
  return ansicht(zugang)
}

/** „Wer ist das?“ beantworten; nur Anzeige, vergibt kein Recht. */
export async function ordneVonHandZu(libraryId: string, anfragend: string, body: unknown): Promise<ZugriffeAnsicht> {
  const zugang = await verlangeZugang(libraryId, anfragend)
  if (zugang.sicht !== 'voll') throw new EinladungFehler('Das können Owner und Co-Creators.', 403)
  const eingabe = leseEingabe(body)
  const { library, owner, ich } = zugang
  const [stand, personen] = await Promise.all([ladeZugriffsstand(libraryId, ortVon(library)), eintraege(libraryId, owner)])
  await klaere(stand, personen, eingabe, ich)
  return ansicht(zugang)
}

async function ansicht({ library, owner, ich, sicht }: Zugang): Promise<ZugriffeAnsicht> {
  const aufRechner = liegtAufRechner(library)
  const [personen, stand, vermerk] = await Promise.all([
    eintraege(library.id, owner),
    aufRechner ? rechnerStand(library) : ladeZugriffsstand(library.id, ortVon(library)),
    ladeGastVermerk(library.id),
  ])
  const gastgeber = vermerk && vermerk.verbindungId === library.storageConnectionId ? vermerk.gastgeberKonto : null
  // Offene Einladungen gehen Lesende nichts an; fuer die Zuordnung zaehlen sie dort trotzdem.
  const namen = await verlangeClerkNamen([...new Set([...(gastgeber ? [gastgeber] : []), ...personen.flatMap((p) => [p.email, ...(p.von ? [p.von] : [])])])])
  const name = (email: string) => namen.get(normalizeEmail(email)) ?? null
  return baueAnsicht({
    raum: library.config?.publicPublishing?.publicName || library.label,
    owner, gastgeber, ich, sicht, stand, name, pruefbar: !aufRechner, eintraege: sortiert(personen, name),
  })
}

const rechnerStand = (library: Library): Zugriffsstand => ({ _id: library.id, ort: ortVon(library), ergebnis: AUF_RECHNER, geprueftAm: null, fehler: null, zuordnungen: [], salz: '' })

function sortiert(personen: Eintrag[], name: (email: string) => string | null): Eintrag[] {
  // Wer schon dabei ist und eine neue Rolle angeboten bekam, steht nur einmal da.
  const dabei = new Set(personen.filter((p) => !p.offen).map((p) => p.email))
  return personen.filter((p) => !p.offen || !dabei.has(p.email)).sort((a, b) =>
    Number(a.offen) - Number(b.offen) || REIHENFOLGE[a.rolle] - REIHENFOLGE[b.rolle] || (name(a.email) ?? '\uffff').localeCompare(name(b.email) ?? '\uffff'))
}
