/**
 * Plaetze fuer Gaeste (ADR 0017): Der Gastgeber waehlt eine Person, einen
 * Speicher und einen Ordner an beliebiger Stelle. Ohne Platz kein Gast.
 */

import 'server-only'
import { normalizeEmail } from '@/lib/auth/user-email'
import { clerkNamen } from '@/lib/library-access/mitglieder-fuer-begleitung'
import { legeVerzeichnisAn } from '@/lib/mcp/bibliothek-zielordner'
import { listeGastPlaetze, loescheGastPlatz, setzeGastPlatz } from '@/lib/repositories/gast-platz-repo'
import { listeGastVermerke } from '@/lib/repositories/gast-speicher-repo'
import { listMembers } from '@/lib/repositories/library-members-repo'
import { getStorageConnection, listStorageConnections } from '@/lib/repositories/storage-connections-repo'
import { LibraryService } from '@/lib/services/library-service'
import type { GastOrdnerEintrag, GastgeberAnsicht } from '@/types/gast-library'
import { GastFehler } from './fehler'
import { gastgeberProvider, ordnerName, speicherAntwortetNicht } from './gastgeber'
import { GAST_SPEICHER_TYP } from './zugang'

const teile = (pfad: string): string[] => pfad.split('/').map((t) => t.trim()).filter(Boolean)
const schluessel = (pfad: string): string[] => teile(pfad).map((t) => t.normalize('NFC').toLowerCase())

/** Ist `innen` derselbe Ordner wie `aussen` oder liegt er darin? */
function liegtIn(innen: string, aussen: string): boolean {
  const ziel = schluessel(innen)
  return schluessel(aussen).every((t, i) => t === ziel[i])
}

/**
 * Niemand soll ueber einen gemeinsamen Ordner die Dateien eines anderen sehen:
 * nicht in einer Library des Gastgebers, nicht im Ordner eines anderen Gastes.
 */
export async function pruefePlatz(gastgeber: string, gast: string, verbindungId: string, ordner: string): Promise<void> {
  const person = normalizeEmail(gast)
  const [libraries, plaetze, vermerke] = await Promise.all([
    LibraryService.getInstance().getUserLibraries(gastgeber), listeGastPlaetze(gastgeber), listeGastVermerke(gastgeber),
  ])
  const eigene = libraries.find((l) => l.storageConnectionId === verbindungId && liegtIn(ordner, l.path ?? ''))
  if (eigene) {
    throw new GastFehler(`Dieser Ordner liegt in deiner Library „${eigene.label}“. Wer dort dabei ist, könnte die Dateien des Gastes sehen. Bitte einen Ordner außerhalb wählen.`, 409)
  }
  const andere = [...plaetze.map((p) => ({ ...p, pfad: p.ordner })), ...vermerke]
    .some((p) => p.gast !== person && p.verbindungId === verbindungId && (liegtIn(ordner, p.pfad) || liegtIn(p.pfad, ordner)))
  if (andere) throw new GastFehler('Diesen Ordner nutzt schon ein anderer Gast, oder er überschneidet sich damit. Bitte einen anderen wählen.', 409)
}

async function eigeneVerbindung(gastgeber: string, id: unknown) {
  if (typeof id !== 'string' || !id) throw new GastFehler('Bitte einen Speicher wählen.', 400)
  const verbindung = await getStorageConnection(gastgeber, id)
  if (!verbindung) throw new GastFehler('Diese Speicher-Verbindung gehört nicht zu diesem Konto.', 403)
  if (verbindung.type !== GAST_SPEICHER_TYP) throw new GastFehler('Gäste gehen vorerst nur mit einer Nextcloud-Verbindung.', 400)
  return verbindung
}

/** Aktive Co-Creators in den Libraries des Gastgebers. */
async function mitarbeitende(gastgeber: string): Promise<Set<string>> {
  const libraries = await LibraryService.getInstance().getUserLibraries(gastgeber)
  const alle = (await Promise.all(libraries.map((l) => listMembers(l.id)))).flat()
  const aktive = alle.filter((m) => m.role === 'co-creator' && (m.status ?? 'active') === 'active').map((m) => normalizeEmail(m.userEmail))
  return new Set(aktive.filter((email) => email !== normalizeEmail(gastgeber)))
}

export async function setzePlatz(gastgeber: string, roh: unknown): Promise<void> {
  const e = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const person = typeof e.person === 'string' ? normalizeEmail(e.person) : ''
  if (!person) throw new GastFehler('Bitte einen Gast wählen.', 400)
  if (!(await mitarbeitende(gastgeber)).has(person)) throw new GastFehler('Gast kann nur sein, wer in einer deiner Libraries mitarbeitet.', 404)
  const verbindung = await eigeneVerbindung(gastgeber, e.verbindungId)
  const namen = typeof e.ordner === 'string' ? teile(e.ordner) : []
  if (namen.length === 0) throw new GastFehler('Bitte einen Ordner wählen.', 400)
  const ordner = `/${namen.map((t) => ordnerName(t, 'Ordner')).join('/')}`
  await pruefePlatz(gastgeber, person, verbindung.id, ordner)
  try {
    await legeVerzeichnisAn(await gastgeberProvider(gastgeber, verbindung.id), ordner)
  } catch (error) {
    throw speicherAntwortetNicht('Ordner für Gast anlegen', error)
  }
  await setzeGastPlatz(gastgeber, person, { verbindungId: verbindung.id, ordner })
}

/** Keine neuen Libraries mehr; vorhandene beendet man einzeln. */
export async function entfernePlatz(gastgeber: string, id: string): Promise<void> {
  if (!(await loescheGastPlatz(gastgeber, id))) throw new GastFehler('Dieser Gast steht nicht in deiner Liste.', 404)
}

/** Unterordner zum Auswaehlen, nur auf einer eigenen Verbindung. */
export async function listeOrdner(gastgeber: string, verbindungId: string | null, pfad: string | null): Promise<GastOrdnerEintrag[]> {
  const verbindung = await eigeneVerbindung(gastgeber, verbindungId)
  let kinder
  try {
    const provider = await gastgeberProvider(gastgeber, verbindung.id)
    const lies = async (id: string) => (await provider.listItemsById(id)).filter((k) => k.type === 'folder')
    kinder = await lies('root')
    for (const teil of teile(pfad ?? '')) {
      const treffer = kinder.find((k) => k.metadata.name === teil)
      if (!treffer) throw new GastFehler('Diesen Ordner gibt es nicht mehr.', 404)
      kinder = await lies(treffer.id)
    }
  } catch (error) {
    if (error instanceof GastFehler) throw error
    throw speicherAntwortetNicht('Ordner auflisten', error)
  }
  return kinder.map((k) => ({ name: k.metadata.name })).filter((k) => !k.name.startsWith('.')).sort((a, b) => a.name.localeCompare(b.name, 'de'))
}

export async function ladePlaetze(gastgeber: string): Promise<Pick<GastgeberAnsicht, 'plaetze' | 'waehlbar'>> {
  const [plaetze, aktive, verbindungen] = await Promise.all([listeGastPlaetze(gastgeber), mitarbeitende(gastgeber), listStorageConnections(gastgeber)])
  const mitPlatz = new Set(plaetze.map((p) => p.gast))
  const namen = await clerkNamen([...new Set([...mitPlatz, ...aktive])])
  const nachName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'de')
  return {
    plaetze: plaetze.map((p) => ({
      id: p._id, person: p.gast, name: namen.get(p.gast) ?? p.gast, verbindungId: p.verbindungId,
      speicher: verbindungen.find((v) => v.id === p.verbindungId)?.label ?? null, ordner: p.ordner, arbeitetMit: aktive.has(p.gast),
    })).sort(nachName),
    waehlbar: [...aktive].filter((person) => !mitPlatz.has(person)).map((person) => ({ person, name: namen.get(person) ?? person })).sort(nachName),
  }
}
