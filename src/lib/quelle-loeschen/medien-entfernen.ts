/**
 * @fileoverview Medien einer geloeschten Quelle aus der Medienablage und aus
 * den Kopien im Library-Ordner (`.knowledgescout/medien/`) entfernen.
 *
 * Der Ordnername einer Quelle in der Ablage ist ihre bereinigte, auf 63
 * Zeichen gekuerzte Kennung (`sanitizeLibraryId`). Bei Kennungen aus Pfaden
 * teilen sich dadurch mehrere Quellen eines tiefen Ordners EINEN Medienordner.
 * Dann wird nur geloescht, was nachweislich allein zur geloeschten Quelle
 * gehoert: Ihr Twin oder ihre Lesersicht nennt die Datei, und keine andere
 * Quelle desselben Medienordners nennt sie. Der Rest wird gemeldet.
 *
 * @module quelle-loeschen
 */
import 'server-only'
import { loescheNachPlan, ordnerDerQuelle, planeLoeschen, type AblageDatei } from '@/lib/freigabe/freigabe-wechsel-ablage'
import { MEDIEN_ORDNER } from '@/lib/library/medien/adressen'
import { createMediaStore, resolveMediaConfig } from '@/lib/media/create-media-store'
import { verlangeMedienablageDieserInstanz } from '@/lib/media/medienablage-der-library'
import { leseIngestierteFileIds, zaehleTwinBestand } from '@/lib/repositories/bestand-zaehlen'
import type { IndexOrt } from '@/lib/repositories/index-ort'
import { getShadowTwinsBySourceIds } from '@/lib/repositories/shadow-twin-repo'
import { getByFileIds } from '@/lib/repositories/vector-repo'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'

/** Ab dieser Laenge kann der Medienordner gekuerzt, also geteilt sein. */
const GEKUERZT_AB = 63

export interface MedienErgebnis {
  geloescht: number
  uebrig: string[]
  /** Pfade im geteilten Medienordner, die keine Quelle nennt; bleiben liegen. */
  unklar: string[]
}

const dateiname = (pfad: string) => pfad.slice(pfad.lastIndexOf('/') + 1)

function nennt(text: string, datei: AblageDatei): boolean {
  const name = dateiname(datei.pfad)
  return text.includes(name) || text.includes(encodeURIComponent(name))
}

/** Twins und Lesersichten als Text; darin wird nur nach Dateinamen der Ablage gesucht. */
async function textDerQuellen(libraryId: string, ort: IndexOrt, ids: string[]): Promise<string> {
  const [twins, lesersicht] = await Promise.all([getShadowTwinsBySourceIds({ libraryId, sourceIds: ids }), getByFileIds(ort, ids)])
  return JSON.stringify([...twins.values(), ...lesersicht.values()])
}

/** Andere Quellen der Library, deren Medien im selben Ordner der Ablage liegen. */
async function mitbewohner(library: Library, ort: IndexOrt, sourceId: string, geloeschte: ReadonlySet<string>): Promise<string[]> {
  const ordner = ordnerDerQuelle(library.id, sourceId)[0]
  const teile = ordner.split('/')
  if (teile[teile.length - 2].length < GEKUERZT_AB) return []
  const [twins, index] = await Promise.all([zaehleTwinBestand(library.id), leseIngestierteFileIds(ort)])
  const alle = new Set([...twins.map((t) => t.sourceId), ...index])
  return [...alle].filter((id) => !geloeschte.has(id) && ordnerDerQuelle(library.id, id)[0] === ordner)
}

/** Kopien unter `.knowledgescout/medien/<pfad>`; `pfade` ohne den Library-Teil. */
async function loescheKopien(provider: StorageProvider, pfade: string[]): Promise<void> {
  const jeOrdner = new Map<string, Set<string>>()
  for (const pfad of pfade) {
    const ordner = pfad.slice(0, pfad.lastIndexOf('/'))
    jeOrdner.set(ordner, (jeOrdner.get(ordner) ?? new Set()).add(dateiname(pfad)))
  }
  for (const [ordner, namen] of jeOrdner) {
    let id: string | undefined = 'root'
    for (const teil of ['.knowledgescout', MEDIEN_ORDNER, ...ordner.split('/')]) {
      id = (await provider.listItemsById(id)).find((k) => k.type === 'folder' && k.metadata.name === teil)?.id
      if (!id) break // Die Kopien sind freiwillig: ohne Ordner gibt es keine.
    }
    if (!id) continue
    for (const datei of await provider.listItemsById(id)) {
      if (datei.type === 'file' && namen.has(datei.metadata.name)) await provider.deleteItem(datei.id)
    }
  }
}

/** Welche der Pfade liegen noch in der Ablage? (nach dem Loeschen aller Quellen) */
export async function nochInDerAblage(library: Library, pfade: Iterable<string>): Promise<string[]> {
  const store = createMediaStore(library.config)
  const da: string[] = []
  for (const pfad of pfade) if (await store.exists(pfad)) da.push(pfad)
  return da
}

/** `eigenerText`: Twin und Lesersicht der Quelle, gelesen VOR ihrem Entfernen; leer = es gab keine. */
export async function entferneMedien(args: {
  library: Library
  ort: IndexOrt
  provider: StorageProvider
  sourceId: string
  eigenerText: string
  geloeschte: ReadonlySet<string>
}): Promise<MedienErgebnis> {
  const { library, sourceId } = args
  const nichts: MedienErgebnis = { geloescht: 0, uebrig: [], unklar: [] }
  if (!resolveMediaConfig(library.config)) return nichts
  try {
    await verlangeMedienablageDieserInstanz(library.id, 'Medien der gelöschten Quelle entfernen')
  } catch (error) {
    // Ohne Twin und Lesersicht gab es an der Web-Instanz nie Medien dieser Datei.
    if (args.eigenerText === '') return nichts
    throw error
  }
  const store = createMediaStore(library.config)
  const plan = await planeLoeschen({ store, libraryId: library.id, sourceId, behaltenPfade: new Set() })
  if (plan.loeschen.length === 0) return nichts

  const uebrig: string[] = []
  let unklar: string[] = []
  const andere = await mitbewohner(library, args.ort, sourceId, args.geloeschte)
  if (andere.length > 0) {
    const fremderText = await textDerQuellen(library.id, args.ort, andere)
    const eigene = plan.loeschen.filter((d) => nennt(args.eigenerText, d) && !nennt(fremderText, d))
    unklar = plan.loeschen.filter((d) => !nennt(args.eigenerText, d) && !nennt(fremderText, d)).map((d) => d.pfad)
    plan.loeschen = eigene
  }
  const { geloescht, fehler } = await loescheNachPlan(store, plan)
  uebrig.push(...fehler.map((f) => `${f.pfad}: ${f.grund}`))
  try {
    await loescheKopien(args.provider, plan.loeschen.map((d) => d.pfad.slice(d.pfad.indexOf('/') + 1)))
  } catch (error) {
    uebrig.push(`Kopien unter .knowledgescout/${MEDIEN_ORDNER}: ${error instanceof Error ? error.message : String(error)}`)
  }
  return { geloescht, uebrig, unklar }
}
