/**
 * @fileoverview Welche Dateien trifft ein bewusstes Loeschen? (vor dem Loeschen gesammelt)
 *
 * Nach dem Loeschen kennt der Speicher die Kennungen nicht mehr; ohne sie
 * faende niemand mehr die Twins eines geloeschten Ordners. Deshalb: erst
 * vollstaendig sammeln, dann loeschen. Ist der Ordner nicht vollstaendig
 * lesbar oder zu gross, wirft die Funktion, und es wird nichts geloescht.
 *
 * @module quelle-loeschen
 */
import type { StorageItem, StorageProvider } from '@/lib/storage/types'
import { generateShadowTwinFolderNameVariants } from '@/lib/storage/shadow-twin'

/** Obergrenze der Ordner-Listings je Loeschen (Zeitlimit von Route und Bruecke). */
export const MAX_ORDNER_JE_LOESCHEN = 1000
const PARALLEL = 5

/**
 * Kennungen aller Dateien, die mit `item` verschwinden. Uebersprungen wird nur
 * der Twin-Ordner einer Datei, die daneben liegt: Darin stehen Artefakte, keine
 * Quellen. Andere Ordner mit `_` am Anfang koennen Quellen enthalten.
 */
export async function sammleQuellen(provider: Pick<StorageProvider, 'listItemsById'>, item: StorageItem): Promise<string[]> {
  if (item.type === 'file') return [item.id]
  const quellen: string[] = []
  let offen = [item.id]
  let gelistet = 0
  while (offen.length > 0) {
    const stapel = offen.slice(0, PARALLEL)
    offen = offen.slice(PARALLEL)
    gelistet += stapel.length
    if (gelistet > MAX_ORDNER_JE_LOESCHEN) {
      throw new Error(
        `Der Ordner „${item.metadata.name}“ hat mehr als ${MAX_ORDNER_JE_LOESCHEN} Unterordner. ` +
        'Nichts gelöscht. Bitte die Unterordner einzeln löschen.',
      )
    }
    for (const eintraege of await Promise.all(stapel.map((id) => provider.listItemsById(id)))) {
      const dateien = eintraege.filter((e) => e.type === 'file')
      const twinOrdner = new Set(dateien.flatMap((d) => generateShadowTwinFolderNameVariants(d.metadata.name)))
      quellen.push(...dateien.map((d) => d.id))
      offen.push(...eintraege.filter((e) => e.type === 'folder' && !twinOrdner.has(e.metadata.name)).map((e) => e.id))
    }
  }
  return quellen
}
