/**
 * @fileoverview Datei oder Ordner bewusst loeschen, samt allem, was
 * KnowledgeScout dazu gespeichert hat. EIN Weg fuer App und Bruecke.
 *
 * Reihenfolge: Quellen sammeln und laufende Auftraege ausschliessen
 * (scheitert das, bleibt alles stehen), im
 * Speicher loeschen (scheitert das, bleiben die Twins stehen), dann die Spuren
 * entfernen. Bewusst NICHT in `StorageProvider.deleteItem`: Das nutzen auch
 * Verschieben, Ersetzen und der Abgleich, und die duerfen keinen Twin loeschen.
 *
 * @module quelle-loeschen
 */
import 'server-only'
import { isMongoShadowTwinId } from '@/lib/shadow-twin/mongo-shadow-twin-id'
import { findShadowTwinFolder } from '@/lib/storage/shadow-twin'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { meldeGeloescht } from '@/lib/urheberschaft/ereignisse-schreiben'
import { verlangeKeineAktivenAuftraege } from './auftraege-bereinigen'
import { sammleQuellen } from './quellen-sammeln'
import { entferneSpuren, grundAus, type SpurenErgebnis } from './spuren-entfernen'

export interface LoeschErgebnis extends SpurenErgebnis {
  name: string
  typ: 'file' | 'folder'
}

export async function loescheQuelle(args: {
  library: Library
  userEmail: string
  provider: StorageProvider
  itemId: string
}): Promise<LoeschErgebnis> {
  const { library, userEmail, provider, itemId } = args
  if (!itemId || itemId === 'root') throw new Error('Der Hauptordner der Library kann nicht gelöscht werden.')
  if (isMongoShadowTwinId(itemId)) throw new Error('Das ist ein Artefakt aus der Datenbank, keine Datei im Speicher.')

  const item = await provider.getItemById(itemId)
  const sourceIds = await sammleQuellen(provider, item)
  await verlangeKeineAktivenAuftraege(library.id, sourceIds)
  const twinOrdner = item.type === 'file' ? await findShadowTwinFolder(item.parentId, item.metadata.name, provider) : null

  await provider.deleteItem(item.id)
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
  return { name: item.metadata.name, typ: item.type, ...spuren, uebrig: [...ordnerRest, ...spuren.uebrig] }
}
