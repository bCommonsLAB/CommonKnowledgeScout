/**
 * Gastgeber (ADR 0017): bei wem eine Person Gast sein darf, und der Zugang zu
 * seinem Speicher, um dort Ordner anzulegen.
 */

import 'server-only'
import { normalizeEmail } from '@/lib/auth/user-email'
import { getSelfBaseUrl } from '@/lib/env'
import { clerkNamen } from '@/lib/library-access/mitglieder-fuer-begleitung'
import { plaetzeFuerGast, type GastPlatz } from '@/lib/repositories/gast-platz-repo'
import { listMembershipsByEmail } from '@/lib/repositories/library-members-repo'
import { LibraryService } from '@/lib/services/library-service'
import { toFactoryLibrary } from '@/lib/storage-connections/library-storage'
import { LibraryGrenzeFehler, pruefeEintragsname } from '@/lib/storage/library-grenze'
import { getServerStorageFactory } from '@/lib/storage/storage-factory-server'
import type { StorageProvider } from '@/lib/storage/types'
import type { GastgeberAngebot } from '@/types/gast-library'
import type { Library } from '@/types/library'
import { GastFehler } from './fehler'
import { GAST_SPEICHER_TYP } from './zugang'

/** Prueft einen Namen, der zu einem Ordner wird; wirft `GastFehler` mit Klartext. */
export function ordnerName(roh: unknown, was: string): string {
  const name = typeof roh === 'string' ? roh.trim() : ''
  if (!name) throw new GastFehler(`${was} fehlt.`, 400)
  if (name.length > 120) throw new GastFehler(`${was}: höchstens 120 Zeichen.`, 400)
  try {
    return pruefeEintragsname(name, 'gast-library')
  } catch (error) {
    if (error instanceof LibraryGrenzeFehler) throw new GastFehler(`${was}: ${error.message}`, 400)
    throw error
  }
}

/** Provider an der Wurzel der Verbindung des Gastgebers: nur, um Ordner fuer Gaeste anzulegen. */
export async function gastgeberProvider(kontoEmail: string, verbindungId: string): Promise<StorageProvider> {
  const id = `gastgeber:${verbindungId}`
  const wurzel: Library = { id, label: 'Speicher des Gastgebers', type: GAST_SPEICHER_TYP, path: '', isEnabled: true, transcription: 'shadowTwin', storageConnectionId: verbindungId, config: {} }
  const factory = getServerStorageFactory()
  factory.setApiBaseUrl(getSelfBaseUrl())
  factory.setUserEmail(kontoEmail)
  factory.setLibraries([await toFactoryLibrary(wurzel, '', kontoEmail)])
  return factory.getProvider(id)
}

/** Ein Fehler des Speichers kann Konto und Adresse nennen: ins Protokoll nur seine Art. */
export function speicherAntwortetNicht(was: string, error: unknown): GastFehler {
  console.error(`[gast-library] ${was} gescheitert:`, { art: error instanceof Error ? error.name : typeof error, status: (error as { status?: unknown } | null)?.status })
  return new GastFehler('Der Speicher hat nicht geantwortet. Bitte später noch einmal versuchen.', 502)
}

/** Gastgeber, bei denen diese Person Gast sein darf: Sie haben ihr einen Platz gegeben, und sie arbeitet noch mit. */
async function gastgeberFuer(email: string): Promise<Array<{ platz: GastPlatz; libraryId: string }>> {
  const service = LibraryService.getInstance()
  const raumVon = new Map<string, string>()
  for (const m of await listMembershipsByEmail(email, 'co-creator')) {
    const owner = await service.findOwnerEmailForLibraryId(m.libraryId)
    const konto = owner ? normalizeEmail(owner) : ''
    if (konto && konto !== normalizeEmail(email) && !raumVon.has(konto)) raumVon.set(konto, m.libraryId)
  }
  return (await plaetzeFuerGast(email, [...raumVon.keys()])).map((platz) => {
    const libraryId = raumVon.get(platz.gastgeberKonto)
    if (!libraryId) throw new Error('Gastgeber ohne gemeinsame Library')
    return { platz, libraryId }
  })
}

export async function ladeAngebote(email: string): Promise<GastgeberAngebot[]> {
  const treffer = await gastgeberFuer(email)
  const namen = await clerkNamen(treffer.map((t) => t.platz.gastgeberKonto))
  return Promise.all(treffer.map(async ({ platz, libraryId }) => {
    const library = await LibraryService.getInstance().getLibraryById(libraryId)
    return { kennung: platz._id, name: namen.get(platz.gastgeberKonto) ?? null, raum: library?.config?.publicPublishing?.publicName || library?.label || '' }
  }))
}

/** Prueft auf dem Server noch einmal, ob die Person bei diesem Gastgeber Gast sein darf. */
export async function verlangePlatz(email: string, kennung: unknown): Promise<GastPlatz> {
  const treffer = (await gastgeberFuer(email)).find((t) => t.platz._id === kennung)
  if (!treffer) throw new GastFehler('Bei dieser Person kannst du gerade nicht Gast sein.', 403)
  return treffer.platz
}
