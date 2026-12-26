/**
 * @fileoverview Der ganze Speicher einer Library in einem Durchgang: jede Datei
 * mit Kennung, Name, Groesse und Pfad. Bricht ab, sobald ein Ordner nicht
 * lesbar ist: Aus einem halben Bild folgt nie „die Datei fehlt“.
 *
 * @module quelle-loeschen
 */
import type { StorageItem, StorageProvider } from '@/lib/storage/types'

export interface SpeicherDatei { id: string; name: string; groesse: number | null; pfad: string }

const GLEICHZEITIG = 6
const MAX_ORDNER = 20_000

export async function durchlaufeSpeicher(provider: Pick<StorageProvider, 'listItemsById'>, maxOrdner = MAX_ORDNER): Promise<SpeicherDatei[]> {
  const dateien: SpeicherDatei[] = []
  const gesehen = new Set(['root'])
  let ebene = [{ id: 'root', pfad: '' }]
  while (ebene.length > 0) {
    const naechste: typeof ebene = []
    for (let i = 0; i < ebene.length; i += GLEICHZEITIG) {
      const gruppe = ebene.slice(i, i + GLEICHZEITIG)
      const inhalte: StorageItem[][] = await Promise.all(gruppe.map((o) => provider.listItemsById(o.id)))
      inhalte.forEach((items, k) => {
        for (const item of items) {
          const pfad = `${gruppe[k].pfad}/${item.metadata.name}`
          if (item.type === 'file') dateien.push({ id: item.id, name: item.metadata.name, groesse: item.metadata.size || null, pfad })
          else if (!gesehen.has(item.id)) {
            gesehen.add(item.id)
            naechste.push({ id: item.id, pfad })
          }
        }
      })
      if (gesehen.size > maxOrdner) throw new Error(`Der Speicher hat mehr als ${maxOrdner} Ordner und wurde nicht ganz gelesen`)
    }
    ebene = naechste
  }
  return dateien
}
