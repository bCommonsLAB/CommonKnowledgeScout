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
import { istKennungAndererBauart, istNichtGefunden, verlangeVerlaesslicheAntwort } from './nicht-gefunden'
import type { SpurArt, SpurenZahl } from './spuren-arten'
import { entferneSpuren, grundAus, type SpurenErgebnis } from './spuren-entfernen'
import { ermittleWeitereSpuren, nachher, type GefundeneSpuren, type WeitereNachher } from './weitere-spuren'

export async function verlangeFehlendeQuelle(provider: StorageProvider, sourceId: string): Promise<void> {
  // Ein falsch eingestellter oder nicht verbundener Speicher meldet sonst JEDE Quelle als fehlend.
  const wurzel = await provider.listItemsById('root')
  if (wurzel.length === 0) throw new Error('Der Speicher der Library ist leer oder nicht richtig verbunden. Nichts gelöscht.')
  let item: StorageItem
  try {
    item = await provider.getItemById(sourceId)
  } catch (error) {
    const unsicher = (grund: string) => new Error(`Es ist nicht sicher, ob die Quelle fehlt (${grund}). Nichts gelöscht.`)
    if (!istNichtGefunden(error)) throw unsicher(grundAus(error))
    if (istKennungAndererBauart(sourceId, wurzel)) throw unsicher('Die Kennung stammt aus einem anderen Speicher')
    await verlangeVerlaesslicheAntwort(provider, wurzel).catch((e: unknown) => { throw unsicher(grundAus(e)) })
    return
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
  | { vorschau: true; sourceName: string | null; transkript: boolean; vorlagen: string[]; imIndex: boolean; twinOrdner: boolean; auftraege: number; weitere: SpurenZahl[]; nichtPruefbar: GefundeneSpuren['nichtPruefbar']; hinweise: string[] }
  | ({ vorschau: false; twinOrdnerGeloescht: boolean } & SpurenErgebnis & WeitereNachher)

export async function loescheVerwaistenTwin(args: {
  library: Library
  userEmail: string
  provider: StorageProvider
  sourceId: string
  nurVorschau: boolean
  /** Weitere Spuren, die mit weg sollen; alles andere bleibt und wird genannt. */
  mitloeschen?: readonly SpurArt[]
}): Promise<VerwaistErgebnis> {
  const { library, provider, sourceId } = args
  await verlangeFehlendeQuelle(provider, sourceId)

  const twin = (await getShadowTwinsBySourceIds({ libraryId: library.id, sourceIds: [sourceId] })).get(sourceId)
  const imIndex = (await getByFileIds(indexOrtFuer(library), [sourceId])).has(sourceId)
  const auftraege = await findeAuftraegeZuQuellen(library.id, [sourceId])
  const name = twin?.sourceName ?? auftraege[0]?.name ?? null
  const mitloeschen = args.mitloeschen ?? []
  const weitere = await ermittleWeitereSpuren({ library, userEmail: args.userEmail, sourceIds: [sourceId], namen: name ? [name] : [] })
  if (!twin && !imIndex && auftraege.length === 0 && weitere.weitere.length === 0 && !(await getTranscriptSegments({ libraryId: library.id, sourceId }))) {
    throw new Error('Zu dieser sourceId gibt es in der Library weder Twin noch Index-Eintrag noch Aufträge noch weitere Spuren. Nichts gelöscht.')
  }
  const ordner = twin ? await findeTwinOrdner(provider, twin) : null
  if (args.nurVorschau) {
    return {
      vorschau: true, sourceName: name, transkript: Boolean(twin?.artifacts?.transcript),
      vorlagen: Object.keys(twin?.artifacts?.transformation ?? {}), imIndex, twinOrdner: ordner !== null, auftraege: auftraege.length,
      weitere: weitere.weitere, nichtPruefbar: weitere.nichtPruefbar, hinweise: weitere.hinweise,
    }
  }
  await verlangeKeineAktivenAuftraege(library.id, [sourceId])
  const mitgeloescht = await weitere.entferne(mitloeschen)
  const uebrig: SpurenErgebnis['uebrig'] = []
  if (ordner) {
    try {
      await provider.deleteItem(ordner.id)
    } catch (error) {
      uebrig.push({ sourceId, name: ordner.metadata.name, was: 'twin-ordner', grund: grundAus(error) })
    }
  }
  const spuren = await entferneSpuren({ library, userEmail: args.userEmail, provider, sourceIds: [sourceId], alle: true })
  await meldeGeloescht({ libraryId: library.id, userEmail: args.userEmail }, { id: sourceId, name, typ: 'datei' })
  return { vorschau: false, twinOrdnerGeloescht: ordner !== null && uebrig.length === 0, ...spuren, uebrig: [...uebrig, ...spuren.uebrig], ...nachher(weitere, mitgeloescht, mitloeschen, spuren.hinweise) }
}
