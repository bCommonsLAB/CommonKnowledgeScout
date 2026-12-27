/**
 * Jeder Gast hat beim Gastgeber einen eigenen Ordner (ADR 0017), darin liegen
 * seine Libraries. So kommen sich gleiche Namen nicht in die Quere, und niemand
 * erfaehrt aus einer Ablehnung, was andere dort haben. Den Namen legt der
 * Gastgeber fest; sonst bekommt der Ordner beim ersten Anlegen den Namen der Person.
 */

import 'server-only'
import { normalizeEmail } from '@/lib/auth/user-email'
import { clerkNamen } from '@/lib/library-access/mitglieder-fuer-begleitung'
import { listeGastOrdner, ordnerSchluessel, PersonOrdnerBelegtFehler, setzeGastOrdner } from '@/lib/repositories/gast-ordner-repo'
import { listeGastVermerke } from '@/lib/repositories/gast-speicher-repo'
import { listMembers } from '@/lib/repositories/library-members-repo'
import { LibraryService } from '@/lib/services/library-service'
import type { GastPerson } from '@/types/gast-library'
import { GastFehler } from './fehler'
import { ordnerName } from './gastgeber'

const VERSUCHE = 50

/** Ordnername aus dem Namen der Person; nie aus ihrer Adresse. */
function ausName(name: string | undefined): string {
  const sauber = (name ?? '').replace(/[^\p{L}\p{N} .'-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
  try {
    return ordnerName(sauber, 'Ordner')
  } catch (error) {
    if (error instanceof GastFehler) return 'Gast'
    throw error
  }
}

function freierName(basis: string, belegt: ReadonlySet<string>): string {
  for (let i = 1; i <= VERSUCHE; i += 1) {
    const name = i === 1 ? basis : `${basis} ${i}`
    if (!belegt.has(ordnerSchluessel(name))) return name
  }
  throw new GastFehler('Für diese Person ist kein freier Ordnername gefunden worden. Bitte einen festlegen.', 409)
}

/** Ordner dieser Person; beim ersten Mal wird er vergeben und bleibt dann. */
export async function ordnerFuerGast(gastgeber: string, gast: string): Promise<string> {
  const person = normalizeEmail(gast)
  const basis = ausName((await clerkNamen([person])).get(person))
  for (let i = 0; i < 5; i += 1) {
    const alle = await listeGastOrdner(gastgeber)
    const eigener = alle.find((o) => o.gast === person)
    if (eigener) return eigener.ordner
    const name = freierName(basis, new Set(alle.map((o) => o.schluessel)))
    try {
      await setzeGastOrdner(gastgeber, person, name)
      return name
    } catch (error) {
      // Im selben Moment vergeben: noch einmal nachsehen.
      if (!(error instanceof PersonOrdnerBelegtFehler)) throw error
    }
  }
  throw new GastFehler('Der Ordner wird gerade vergeben. Bitte noch einmal versuchen.', 409)
}

/** Wer Gast sein darf (aktive Co-Creators) oder schon Gast ist. */
async function moeglicheGaeste(gastgeber: string): Promise<string[]> {
  const konto = normalizeEmail(gastgeber)
  const libraries = await LibraryService.getInstance().getUserLibraries(gastgeber)
  const mitglieder = (await Promise.all(libraries.map((l) => listMembers(l.id)))).flat()
  const aktive = mitglieder.filter((m) => m.role === 'co-creator' && (m.status ?? 'active') === 'active').map((m) => normalizeEmail(m.userEmail))
  const schon = (await listeGastVermerke(gastgeber)).map((v) => v.gast)
  return [...new Set([...aktive, ...schon])].filter((email) => email !== konto)
}

export async function ladeGastPersonen(gastgeber: string): Promise<GastPerson[]> {
  const [personen, ordner] = await Promise.all([moeglicheGaeste(gastgeber), listeGastOrdner(gastgeber)])
  const namen = await clerkNamen(personen)
  const belegt = new Set(ordner.map((o) => o.schluessel))
  return personen
    .map((email) => ({ email, name: namen.get(email) ?? email }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .map(({ email, name }) => {
      const eigener = ordner.find((o) => o.gast === email)
      return { person: email, name, ordner: eigener?.ordner ?? freierName(ausName(namen.get(email)), belegt), vergeben: Boolean(eigener) }
    })
}

/** Gilt fuer neue Libraries dieser Person; vorhandene bleiben, wo sie sind. */
export async function legeGastOrdnerFest(gastgeber: string, roh: unknown): Promise<void> {
  const e = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const person = typeof e.person === 'string' ? normalizeEmail(e.person) : ''
  if (!(await moeglicheGaeste(gastgeber)).includes(person)) throw new GastFehler('Diese Person kann bei dir nicht Gast sein.', 404)
  try {
    await setzeGastOrdner(gastgeber, person, ordnerName(e.ordner, 'Ordner'))
  } catch (error) {
    if (error instanceof PersonOrdnerBelegtFehler) throw new GastFehler(error.message, 409)
    throw error
  }
}
