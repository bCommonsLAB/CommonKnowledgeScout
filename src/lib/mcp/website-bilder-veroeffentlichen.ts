/**
 * @fileoverview Website-Bilder aus dem Library-Storage in den oeffentlichen
 * Blob legen (`bild_veroeffentlichen`, B3) als Dienst.
 *
 * @description
 * Der Kern von `bild_veroeffentlichen`, herausgeloest, damit die Bruecke und
 * der Knopf „Seite veroeffentlichen“ in der App (Welle BR4, ADR 0007) DIESELBE
 * Funktion rufen. Nicht-Bilder werden laut uebersprungen, ein vorhandener Blob
 * wird nur mit `ueberschreiben` ersetzt; jedes abgelegte Bild bekommt seine
 * Kopie unter `.knowledgescout/medien/` (ADR 0015).
 *
 * @module mcp
 */

import type { StorageItem, StorageProvider } from '@/lib/storage/types'
import { bildContentType, veroeffentlicheWebsiteBild, websiteBildZiel } from '@/lib/services/website-image-blob'
import { websiteBildKopieAblegen, type MedienKopie } from '@/lib/library/medien-nachziehen'
import { resolveFolderIdByPath, resolveItemByPath } from './resolve-folder'

export const BILDER_ORDNER_VORGABE = 'web/images'
/** Grenze wie datei_binaer_anlegen (Stufe 1). */
const MAX_BYTES = 6 * 1024 * 1024

export interface BildZeile {
  dateiname: string
  url?: string
  bytes?: number
  vorhanden?: boolean
  uebersprungen?: string
  fehler?: string
  /** Kopie unter `.knowledgescout/medien/website/images/` (ADR 0015); nur, wenn das Bild abgelegt wurde. */
  verzeichnis?: MedienKopie
}

export interface BilderErgebnis {
  zeilen: BildZeile[]
  veroeffentlicht: number
  vorhanden: number
  uebersprungen: number
  gescheitert: number
}

async function quellen(provider: StorageProvider, quellPfad?: string, ordnerPfad?: string): Promise<StorageItem[]> {
  if (quellPfad && ordnerPfad) throw new Error('Entweder quellPfad ODER ordnerPfad — nicht beides')
  if (quellPfad) {
    const item = await resolveItemByPath(provider, quellPfad, 'file')
    return [await provider.getItemById(item.id)]
  }
  const ordnerId = await resolveFolderIdByPath(provider, ordnerPfad ?? BILDER_ORDNER_VORGABE)
  return (await provider.listItemsById(ordnerId)).filter((i) => i.type === 'file')
}

export async function veroeffentlicheWebsiteBilder(args: {
  userEmail: string
  libraryId: string
  provider: StorageProvider
  quellPfad?: string
  ordnerPfad?: string
  ueberschreiben: boolean
}): Promise<BilderErgebnis> {
  const { userEmail, libraryId, provider, quellPfad, ordnerPfad, ueberschreiben } = args
  const ziel = websiteBildZiel(libraryId)
  const items = await quellen(provider, quellPfad, ordnerPfad)
  if (items.length === 0) throw new Error(`Keine Dateien in "${quellPfad ?? ordnerPfad ?? BILDER_ORDNER_VORGABE}"`)

  const zeilen: BildZeile[] = []
  for (const item of items) {
    const dateiname = item.metadata.name
    try {
      const contentType = bildContentType(dateiname)
      if (!contentType) {
        zeilen.push({ dateiname, uebersprungen: 'kein bekanntes Bildformat' })
        continue
      }
      if (item.metadata.size > MAX_BYTES) {
        zeilen.push({ dateiname, uebersprungen: `${item.metadata.size} Bytes — Grenze ${MAX_BYTES}` })
        continue
      }
      const { blob } = await provider.getBinary(item.id)
      const buffer = Buffer.from(await blob.arrayBuffer())
      const ergebnis = await veroeffentlicheWebsiteBild({ ziel, dateiname, buffer, ueberschreiben })
      const verzeichnis = ergebnis.vorhanden ? undefined : await websiteBildKopieAblegen({
        userEmail, libraryId, dateiname, buffer, contentType, ersetzen: ueberschreiben, provider,
      })
      zeilen.push({ ...ergebnis, ...(verzeichnis ? { verzeichnis } : {}) })
    } catch (error) {
      zeilen.push({ dateiname, fehler: error instanceof Error ? error.message : String(error) })
    }
  }
  return {
    zeilen,
    veroeffentlicht: zeilen.filter((z) => z.url && z.vorhanden === false).length,
    vorhanden: zeilen.filter((z) => z.vorhanden === true).length,
    uebersprungen: zeilen.filter((z) => z.uebersprungen).length,
    gescheitert: zeilen.filter((z) => z.fehler).length,
  }
}
