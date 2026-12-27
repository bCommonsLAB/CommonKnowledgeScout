/**
 * Gastgeber (ADR 0017): Wer nimmt Gaeste auf, bei wem darf eine Person Gast
 * sein, und wo auf der Speicher-Verbindung liegen die Ordner der Gaeste.
 */

import 'server-only'
import { normalizeEmail } from '@/lib/auth/user-email'
import { getSelfBaseUrl } from '@/lib/env'
import { clerkNamen } from '@/lib/library-access/mitglieder-fuer-begleitung'
import { legeVerzeichnisAn } from '@/lib/mcp/bibliothek-zielordner'
import { ladeGastgeber, ladeGastgeberListe, speichereGastgeber, type Gastgeber } from '@/lib/repositories/gast-speicher-repo'
import { listMembershipsByEmail } from '@/lib/repositories/library-members-repo'
import { getStorageConnection } from '@/lib/repositories/storage-connections-repo'
import { LibraryService } from '@/lib/services/library-service'
import { toFactoryLibrary } from '@/lib/storage-connections/library-storage'
import { LibraryGrenzeFehler, pruefeEintragsname } from '@/lib/storage/library-grenze'
import { getServerStorageFactory } from '@/lib/storage/storage-factory-server'
import type { StorageProvider } from '@/lib/storage/types'
import type { GastgeberAngebot, GastgeberEinstellung } from '@/types/gast-library'
import type { Library } from '@/types/library'
import { GastFehler } from './fehler'
import { GAST_SPEICHER_TYP } from './zugang'

const teile = (pfad: string): string[] => pfad.split('/').map((t) => t.trim()).filter(Boolean)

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

/**
 * Der Gaeste-Ordner darf in keiner Library des Gastgebers liegen: Deren
 * Mitglieder saehen sonst die Dateien der Gaeste.
 */
export async function pruefeGaesteOrdner(kontoEmail: string, verbindungId: string, ordner: string): Promise<void> {
  const ziel = teile(ordner)
  const eigene = (await LibraryService.getInstance().getUserLibraries(kontoEmail)).filter((l) => l.storageConnectionId === verbindungId)
  const umschliesst = eigene.find((l) => teile(l.path ?? '').every((t, i) => t.toLowerCase() === ziel[i]?.toLowerCase()))
  if (umschliesst) {
    throw new GastFehler(`Dieser Ordner liegt in der Library „${umschliesst.label}“. Wer dort dabei ist, könnte die Dateien der Gäste sehen. Bitte einen Ordner außerhalb wählen.`, 409)
  }
}

/** Provider an der Wurzel der Verbindung des Gastgebers: nur, um Ordner fuer Gaeste anzulegen. */
export async function gastgeberProvider(kontoEmail: string, verbindungId: string): Promise<StorageProvider> {
  const id = `gastgeber:${verbindungId}`
  const wurzel: Library = { id, label: 'Gäste-Ordner', type: GAST_SPEICHER_TYP, path: '', isEnabled: true, transcription: 'shadowTwin', storageConnectionId: verbindungId, config: {} }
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

export async function ladeEinstellung(email: string): Promise<GastgeberEinstellung> {
  const stand = await ladeGastgeber(email)
  return stand ? { an: stand.an, verbindungId: stand.verbindungId, ordner: stand.ordner } : { an: false, verbindungId: null, ordner: '' }
}

export async function speichereEinstellung(email: string, roh: unknown): Promise<void> {
  const e = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  if (typeof e.an !== 'boolean') throw new GastFehler('Bitte angeben, ob Gäste erlaubt sind.', 400)
  if (!e.an) {
    // Ausschalten heisst: keine neuen Gaeste. Bestehende beendet man einzeln.
    const alt = await ladeGastgeber(email)
    if (alt) await speichereGastgeber(email, { an: false, verbindungId: alt.verbindungId, ordner: alt.ordner })
    return
  }
  if (typeof e.verbindungId !== 'string' || !e.verbindungId) throw new GastFehler('Bitte eine Speicher-Verbindung wählen.', 400)
  if (typeof e.ordner !== 'string') throw new GastFehler('Bitte einen Ordner für die Gast-Libraries angeben.', 400)
  const verbindung = await getStorageConnection(email, e.verbindungId)
  if (!verbindung) throw new GastFehler('Diese Speicher-Verbindung gehört nicht zu diesem Konto.', 403)
  if (verbindung.type !== GAST_SPEICHER_TYP) throw new GastFehler('Gäste gehen vorerst nur mit einer Nextcloud-Verbindung.', 400)
  const namen = teile(e.ordner)
  if (namen.length === 0) throw new GastFehler('Bitte einen Ordner für die Gast-Libraries angeben.', 400)
  const ordner = `/${namen.map((t) => ordnerName(t, 'Ordner')).join('/')}`
  await pruefeGaesteOrdner(email, verbindung.id, ordner)
  try {
    await legeVerzeichnisAn(await gastgeberProvider(email, verbindung.id), ordner)
  } catch (error) {
    throw speicherAntwortetNicht('Gäste-Ordner anlegen', error)
  }
  await speichereGastgeber(email, { an: true, verbindungId: verbindung.id, ordner })
}

/** Gastgeber, bei denen diese Person Gast sein darf: Owner von Libraries, in denen sie aktiv mitarbeitet. */
async function gastgeberFuer(email: string): Promise<Array<{ gastgeber: Gastgeber; libraryId: string }>> {
  const service = LibraryService.getInstance()
  const raumVon = new Map<string, string>()
  for (const m of await listMembershipsByEmail(email, 'co-creator')) {
    const owner = await service.findOwnerEmailForLibraryId(m.libraryId)
    const konto = owner ? normalizeEmail(owner) : ''
    if (konto && konto !== normalizeEmail(email) && !raumVon.has(konto)) raumVon.set(konto, m.libraryId)
  }
  return (await ladeGastgeberListe([...raumVon.keys()])).map((gastgeber) => {
    const libraryId = raumVon.get(gastgeber.konto)
    if (!libraryId) throw new Error('Gastgeber ohne gemeinsame Library')
    return { gastgeber, libraryId }
  })
}

export async function ladeAngebote(email: string): Promise<GastgeberAngebot[]> {
  const treffer = await gastgeberFuer(email)
  const namen = await clerkNamen(treffer.map((t) => t.gastgeber.konto))
  return Promise.all(treffer.map(async ({ gastgeber, libraryId }) => {
    const library = await LibraryService.getInstance().getLibraryById(libraryId)
    return { kennung: gastgeber._id, name: namen.get(gastgeber.konto) ?? null, raum: library?.config?.publicPublishing?.publicName || library?.label || '' }
  }))
}

/** Prueft auf dem Server noch einmal, ob die Person bei diesem Gastgeber Gast sein darf. */
export async function verlangeGastgeber(email: string, kennung: unknown): Promise<Gastgeber> {
  const treffer = (await gastgeberFuer(email)).find((t) => t.gastgeber._id === kennung)
  if (!treffer) throw new GastFehler('Bei dieser Person kannst du gerade nicht Gast sein.', 403)
  return treffer.gastgeber
}
