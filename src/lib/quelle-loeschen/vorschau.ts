/**
 * @fileoverview Vor dem Loeschen: Was gibt es zu diesen Dateien? Nur lesend.
 *
 * Liefert Zahlen und die Orte von Sammeldateien, nie Inhalte, Fragen oder
 * Personen (`SpurenVorschau`).
 *
 * @module quelle-loeschen
 */
import 'server-only'
import { findeAuftraegeZuQuellen } from '@/lib/repositories/external-jobs-wartung-repo'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import { getShadowTwinsBySourceIds, type ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import { findeSammeldateienMitQuelle } from '@/lib/repositories/shadow-twin-sammeldatei'
import { getByFileIds } from '@/lib/repositories/vector-repo'
import { supportsCapabilities, type StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { verlangeKeineAktivenAuftraege } from './auftraege-bereinigen'
import { verlangeNichtWurzel } from './quelle-loeschen'
import { sammleQuellen } from './quellen-sammeln'
import type { SammeldateiOrt, SpurenVorschau } from './spuren-arten'
import { grundAus } from './spuren-entfernen'
import { ermittleWeitereSpuren } from './weitere-spuren'

const STAPEL = 50

async function ortVon(provider: StorageProvider, twin: ShadowTwinDocument): Promise<SammeldateiOrt> {
  try {
    return { name: twin.sourceName, ort: await provider.getPathById(twin.sourceId) }
  } catch {
    // Die Sammeldatei selbst kann fehlen; ihr Name genuegt, der Ort wird nicht geraten.
    return { name: twin.sourceName, ort: 'Ort im Speicher nicht gefunden' }
  }
}

interface Lauf { library: Library; userEmail: string; provider: StorageProvider }

/** Vorschau zu Dateien und Ordnern im Speicher. */
export async function ermittleVorschau(args: Lauf & { itemIds: readonly string[] }): Promise<SpurenVorschau> {
  const sourceIds = new Set<string>()
  const namen: string[] = []
  for (const itemId of args.itemIds) {
    const item = await args.provider.getItemById(itemId)
    verlangeNichtWurzel(item)
    if (item.type === 'file') namen.push(item.metadata.name)
    for (const id of await sammleQuellen(args.provider, item)) sourceIds.add(id)
  }
  return vorschauZuQuellen({ ...args, sourceIds: [...sourceIds], namen })
}

/** Vorschau zu Quell-Kennungen, auch wenn die Quelle nicht mehr im Speicher liegt. */
export async function vorschauZuQuellen(args: Lauf & { sourceIds: string[]; namen: readonly string[] }): Promise<SpurenVorschau> {
  const { library, provider, sourceIds } = args
  const zahlen = { twins: 0, indexEintraege: 0, auftraege: 0 }
  const sammel = new Map<string, ShadowTwinDocument>()
  const hinweise: string[] = []
  for (let i = 0; i < sourceIds.length; i += STAPEL) {
    const ids = sourceIds.slice(i, i + STAPEL)
    zahlen.twins += (await getShadowTwinsBySourceIds({ libraryId: library.id, sourceIds: ids })).size
    zahlen.indexEintraege += (await getByFileIds(indexOrtFuer(library), ids)).size
    zahlen.auftraege += (await findeAuftraegeZuQuellen(library.id, ids)).length
    try {
      for (const s of (await Promise.all(ids.map((id) => findeSammeldateienMitQuelle(library.id, id)))).flat()) if (!sourceIds.includes(s.sourceId)) sammel.set(s.sourceId, s)
    } catch (error) {
      hinweise.push(`Ob eine Sammeldatei den Text enthält, war nicht prüfbar: ${grundAus(error)}`)
    }
  }
  const gesperrt = await verlangeKeineAktivenAuftraege(library.id, sourceIds).then(() => null, grundAus)
  const weitere = await ermittleWeitereSpuren({ library, userEmail: args.userEmail, sourceIds, namen: args.namen })
  const korb = supportsCapabilities(provider) ? provider.beschreibeFaehigkeiten() : null
  return {
    dateien: sourceIds.length, selbstverstaendlich: zahlen, weitere: weitere.weitere, nichtPruefbar: weitere.nichtPruefbar,
    sammeldateien: await Promise.all([...sammel.values()].map((s) => ortVon(provider, s))),
    hinweise: [...new Set([...hinweise, ...weitere.hinweise])],
    papierkorb: korb ? { vorhanden: korb.papierkorbVorhanden, tage: korb.aufbewahrungTage } : null,
    gesperrt,
  }
}
