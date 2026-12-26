/**
 * @fileoverview Datei oder Ordner bewusst loeschen, samt allem, was
 * KnowledgeScout dazu gespeichert hat. EIN Weg fuer App und Bruecke.
 *
 * Reihenfolge: Quellen sammeln und laufende Auftraege ausschliessen
 * (scheitert das, bleibt alles stehen), die gewaehlten weiteren Spuren
 * entfernen (scheitert das, bleibt die Quelle stehen und ein zweiter Versuch
 * findet den Rest), im Speicher loeschen (scheitert das, bleiben die Twins
 * stehen), dann die Spuren entfernen, die immer mitgehen. Bewusst NICHT in `StorageProvider.deleteItem`: Das nutzen auch
 * Verschieben, Ersetzen und der Abgleich, und die duerfen keinen Twin loeschen.
 *
 * @module quelle-loeschen
 */
import 'server-only'
import { isMongoShadowTwinId } from '@/lib/shadow-twin/mongo-shadow-twin-id'
import { findShadowTwinFolder } from '@/lib/storage/shadow-twin'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { meldeGeloescht } from '@/lib/urheberschaft/ereignisse-schreiben'
import { verlangeKeineAktivenAuftraege } from './auftraege-bereinigen'
import { sammleQuellen } from './quellen-sammeln'
import type { SpurArt } from './spuren-arten'
import { entferneSpuren, grundAus, type SpurenErgebnis } from './spuren-entfernen'
import { ermittleWeitereSpuren, nachher, schonWeg, type WeitereNachher } from './weitere-spuren'

export interface LoeschErgebnis extends SpurenErgebnis, WeitereNachher {
  /** Sammeldateien und alles, was nicht sicher zuzuordnen war. */
  hinweise: string[]
  name: string
  typ: 'file' | 'folder'
}

/**
 * Der Library-Ordner kann auch unter seiner eigenen Kennung kommen (dann ohne
 * Elternordner). Der Speicher lehnt das zwar ab, aber erst nach den gewaehlten Spuren.
 */
export function verlangeNichtWurzel(item: Pick<StorageItem, 'id' | 'parentId'>): void {
  if (item.id === 'root' || !item.parentId) throw new Error('Der Hauptordner der Library kann nicht gelöscht werden.')
}

export async function loescheQuelle(args: {
  library: Library
  userEmail: string
  provider: StorageProvider
  itemId: string
  /** Weitere Spuren, die mit weg sollen; alles andere bleibt und wird genannt. */
  mitloeschen?: readonly SpurArt[]
}): Promise<LoeschErgebnis> {
  const { library, userEmail, provider, itemId, mitloeschen = [] } = args
  if (!itemId || itemId === 'root') throw new Error('Der Hauptordner der Library kann nicht gelöscht werden.')
  if (isMongoShadowTwinId(itemId)) throw new Error('Das ist ein Artefakt aus der Datenbank, keine Datei im Speicher.')

  const item = await provider.getItemById(itemId)
  verlangeNichtWurzel(item)
  const sourceIds = await sammleQuellen(provider, item)
  await verlangeKeineAktivenAuftraege(library.id, sourceIds)
  const twinOrdner = item.type === 'file' ? await findShadowTwinFolder(item.parentId, item.metadata.name, provider) : null

  // Vor dem Loeschen: Danach fehlen die Vermerke am Index, und die Kennung kennt niemand mehr.
  const weitere = await ermittleWeitereSpuren({ library, userEmail, sourceIds, namen: item.type === 'file' ? [item.metadata.name] : [] })
  const mitgeloescht = await weitere.entferne(mitloeschen)

  try {
    await provider.deleteItem(item.id)
  } catch (error) {
    if (mitgeloescht.length === 0) throw error
    throw new Error(`Der Speicher hat das Löschen abgelehnt: ${grundAus(error)}. ${schonWeg(mitgeloescht)}Die Datei und ihre Aufbereitung sind noch da; bitte erneut löschen.`)
  }
  await meldeGeloescht({ libraryId: library.id, userEmail }, { id: item.id, name: item.metadata.name, typ: item.type === 'folder' ? 'ordner' : 'datei' })

  const ordnerRest: SpurenErgebnis['uebrig'] = []
  if (twinOrdner) {
    try {
      await provider.deleteItem(twinOrdner.id)
    } catch (error) {
      ordnerRest.push({ sourceId: item.id, name: twinOrdner.metadata.name, was: 'twin-ordner', grund: grundAus(error) })
    }
  }
  const spuren = await entferneSpuren({ library, userEmail, provider, sourceIds, alle: item.type === 'file' })
  return { name: item.metadata.name, typ: item.type, ...spuren, uebrig: [...ordnerRest, ...spuren.uebrig], ...nachher(weitere, mitgeloescht, mitloeschen, spuren.hinweise) }
}
