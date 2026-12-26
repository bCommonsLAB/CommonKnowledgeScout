/**
 * @fileoverview Einen verwaisten Twin (Quelle nicht mehr im Speicher) bewusst
 * ueber seine sourceId loeschen. Nie im Stapel und nie von selbst.
 *
 * „Verwaist" heisst: Der Speicher ist erreichbar und sagt ausdruecklich, dass
 * es die Quelle nicht gibt. Jeder andere Fehler (Netz, Anmeldung, Kennung
 * eines anderen Speichers) bricht ab. Geht auch ohne Twin, wenn nur noch die
 * Auftrags-Historie Text der Quelle haelt.
 *
 * @module quelle-loeschen
 */
import 'server-only'
import { findeAuftraegeZuQuellen } from '@/lib/repositories/external-jobs-wartung-repo'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import { getShadowTwinsBySourceIds, type ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import { getTranscriptSegments } from '@/lib/repositories/transcript-segments-repo'
import { getByFileIds } from '@/lib/repositories/vector-repo'
import { generateShadowTwinFolderNameVariants } from '@/lib/storage/shadow-twin'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { meldeGeloescht } from '@/lib/urheberschaft/ereignisse-schreiben'
import { verlangeKeineAktivenAuftraege } from './auftraege-bereinigen'
import { entferneSpuren, grundAus, type SpurenErgebnis } from './spuren-entfernen'

const NICHT_DA = new Set(['NOT_FOUND', 'FILE_NOT_FOUND', 'ENOENT'])

/** Nur die eindeutigen Antworten der Provider; Meldungstexte zaehlen nicht. */
export function istNichtGefunden(error: unknown): boolean {
  const { code, status } = (error ?? {}) as { code?: unknown; status?: unknown }
  return status === 404 || (typeof code === 'string' && NICHT_DA.has(code))
}

async function verlangeFehlendeQuelle(provider: StorageProvider, sourceId: string): Promise<void> {
  // Ein falsch eingestellter oder nicht verbundener Speicher meldet sonst JEDE Quelle als fehlend.
  const wurzel = await provider.listItemsById('root')
  if (wurzel.length === 0) throw new Error('Der Speicher der Library ist leer oder nicht richtig verbunden. Nichts gelöscht.')
  let item: StorageItem
  try {
    item = await provider.getItemById(sourceId)
  } catch (error) {
    if (istNichtGefunden(error)) return
    throw new Error(`Es ist nicht sicher, ob die Quelle fehlt (${grundAus(error)}). Nichts gelöscht.`)
  }
  throw new Error(`Die Quelle „${item.metadata.name}“ liegt noch im Speicher, der Twin ist nicht verwaist. Nichts gelöscht. Zum Löschen der Quelle samt Twin: loeschen.`)
}

/** Twin-Ordner neben der frueheren Quelle; nicht, wenn dort wieder eine gleichnamige Datei liegt. */
async function findeTwinOrdner(provider: StorageProvider, twin: ShadowTwinDocument): Promise<StorageItem | null> {
  let nachbarn: StorageItem[]
  try {
    nachbarn = await provider.listItemsById(twin.parentId)
  } catch (error) {
    if (istNichtGefunden(error)) return null
    throw error
  }
  if (nachbarn.some((n) => n.type === 'file' && n.metadata.name === twin.sourceName)) return null
  const namen = generateShadowTwinFolderNameVariants(twin.sourceName)
  return nachbarn.find((n) => n.type === 'folder' && namen.includes(n.metadata.name)) ?? null
}

export type VerwaistErgebnis =
  | { vorschau: true; sourceName: string | null; transkript: boolean; vorlagen: string[]; imIndex: boolean; twinOrdner: boolean; auftraege: number }
  | ({ vorschau: false; twinOrdnerGeloescht: boolean } & SpurenErgebnis)

export async function loescheVerwaistenTwin(args: {
  library: Library
  userEmail: string
  provider: StorageProvider
  sourceId: string
  nurVorschau: boolean
}): Promise<VerwaistErgebnis> {
  const { library, provider, sourceId } = args
  await verlangeFehlendeQuelle(provider, sourceId)

  const twin = (await getShadowTwinsBySourceIds({ libraryId: library.id, sourceIds: [sourceId] })).get(sourceId)
  const imIndex = (await getByFileIds(indexOrtFuer(library), [sourceId])).has(sourceId)
  const auftraege = await findeAuftraegeZuQuellen(library.id, [sourceId])
  if (!twin && !imIndex && auftraege.length === 0 && !(await getTranscriptSegments({ libraryId: library.id, sourceId }))) {
    throw new Error('Zu dieser sourceId gibt es in der Library weder Twin noch Index-Eintrag noch Aufträge. Nichts gelöscht.')
  }
  const ordner = twin ? await findeTwinOrdner(provider, twin) : null
  if (args.nurVorschau) {
    return {
      vorschau: true, sourceName: twin?.sourceName ?? auftraege[0]?.name ?? null, transkript: Boolean(twin?.artifacts?.transcript),
      vorlagen: Object.keys(twin?.artifacts?.transformation ?? {}), imIndex, twinOrdner: ordner !== null, auftraege: auftraege.length,
    }
  }
  await verlangeKeineAktivenAuftraege(library.id, [sourceId])
  const uebrig: SpurenErgebnis['uebrig'] = []
  if (ordner) {
    try {
      await provider.deleteItem(ordner.id)
    } catch (error) {
      uebrig.push({ sourceId, name: ordner.metadata.name, was: 'twin-ordner', grund: grundAus(error) })
    }
  }
  const spuren = await entferneSpuren({ library, userEmail: args.userEmail, provider, sourceIds: [sourceId], alle: true })
  await meldeGeloescht({ libraryId: library.id, userEmail: args.userEmail }, { id: sourceId, name: twin?.sourceName ?? auftraege[0]?.name ?? null, typ: 'datei' })
  return { vorschau: false, twinOrdnerGeloescht: ordner !== null && uebrig.length === 0, ...spuren, uebrig: [...uebrig, ...spuren.uebrig] }
}
