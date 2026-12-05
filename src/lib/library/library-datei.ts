/**
 * @fileoverview Library-Datei `.knowledgescout/library.json` im Library-Ordner lesen und schreiben.
 *
 * @description
 * Zugriff ausschliesslich ueber das `StorageProvider`-Interface
 * (`storage-abstraction.md`) — dieselbe Funktion arbeitet gegen lokalen
 * Ordner, Nextcloud und OneDrive. Format und Pruefung: `library-datei-format.ts`.
 *
 * Fehlt die Datei, ist das ein benannter Zustand (`fehlt`), kein Fehler und
 * kein Anlass fuer einen Ersatzwert. Laesst sie sich nicht lesen, wirft das
 * Lesen; die Pruefung nennt den Grund (`unlesbar`).
 *
 * @module library/library-datei
 */

import type { StorageItem, StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import {
  LIBRARY_DATEI_NAME,
  LIBRARY_DATEI_ORDNER,
  abweichendeBereiche,
  baueLibraryDatei,
  leseLibraryDateiText,
  libraryDateiInhaltGleich,
  serialisiereLibraryDatei,
  type LibraryDatei,
} from './library-datei-format'

/** Der Ausschnitt des Providers, den die Library-Datei braucht (in Tests leicht zu doubeln). */
export type LibraryDateiProvider = Pick<StorageProvider, 'listItemsById' | 'createFolder' | 'uploadFile' | 'deleteItem' | 'getBinary'>

export const LIBRARY_DATEI_PFAD = `${LIBRARY_DATEI_ORDNER}/${LIBRARY_DATEI_NAME}`

interface Fundstelle {
  ordnerId: string | null
  datei: StorageItem | null
}

async function finde(provider: LibraryDateiProvider): Promise<Fundstelle> {
  const wurzel = await provider.listItemsById('root')
  const ordner = wurzel.find((it) => it.type === 'folder' && it.metadata.name === LIBRARY_DATEI_ORDNER)
  if (!ordner) return { ordnerId: null, datei: null }
  const inhalt = await provider.listItemsById(ordner.id)
  const datei = inhalt.find((it) => it.type === 'file' && it.metadata.name === LIBRARY_DATEI_NAME) ?? null
  return { ordnerId: ordner.id, datei }
}

export interface GeleseneLibraryDatei {
  datei: LibraryDatei
  /** Aenderungszeitpunkt laut Speicher (ISO), wenn der Speicher ihn fuehrt. */
  geaendertAm: string | null
}

function zeitpunkt(item: StorageItem): string | null {
  const wert: unknown = item.metadata.modifiedAt
  if (wert instanceof Date && !Number.isNaN(wert.getTime())) return wert.toISOString()
  return typeof wert === 'string' && wert.trim() !== '' ? wert : null
}

/** Liest die Library-Datei. `null` = es gibt keine; wirft, wenn sie dem Contract nicht entspricht. */
export async function leseLibraryDatei(provider: LibraryDateiProvider): Promise<GeleseneLibraryDatei | null> {
  const { datei } = await finde(provider)
  if (!datei) return null
  const { blob } = await provider.getBinary(datei.id)
  return { datei: leseLibraryDateiText(await blob.text()), geaendertAm: zeitpunkt(datei) }
}

export type LibraryDateiAktion = 'angelegt' | 'aktualisiert' | 'unveraendert'

/**
 * Schreibt die Library-Datei aus dem Stand der Library. Gleicher Inhalt wird
 * nicht neu geschrieben (kein Versions-Rauschen im geteilten Ordner). Eine
 * vorhandene, nicht lesbare Datei wird ersetzt — die Library ist hier die
 * Quelle; der Befund steht in `ersetztUnlesbar`.
 */
export async function schreibeLibraryDatei(
  provider: LibraryDateiProvider,
  library: Library,
  jetzt: Date = new Date(),
): Promise<{ aktion: LibraryDateiAktion; pfad: string; ersetztUnlesbar?: string }> {
  const neu = baueLibraryDatei(library, jetzt)
  const fund = await finde(provider)
  let ersetztUnlesbar: string | undefined
  if (fund.datei) {
    const { blob } = await provider.getBinary(fund.datei.id)
    try {
      if (libraryDateiInhaltGleich(leseLibraryDateiText(await blob.text()), neu)) {
        return { aktion: 'unveraendert', pfad: LIBRARY_DATEI_PFAD }
      }
    } catch (error) {
      ersetztUnlesbar = error instanceof Error ? error.message : String(error)
    }
  }
  const ordnerId = fund.ordnerId ?? (await provider.createFolder('root', LIBRARY_DATEI_ORDNER)).id
  if (fund.datei) await provider.deleteItem(fund.datei.id)
  await provider.uploadFile(ordnerId, new File([serialisiereLibraryDatei(neu)], LIBRARY_DATEI_NAME, { type: 'application/json' }))
  return {
    aktion: fund.datei ? 'aktualisiert' : 'angelegt',
    pfad: LIBRARY_DATEI_PFAD,
    ...(ersetztUnlesbar ? { ersetztUnlesbar } : {}),
  }
}

export type LibraryDateiStand =
  | { stand: 'fehlt'; pfad: string }
  | { stand: 'aktuell'; pfad: string; geschriebenAm: string; formatVersion: number }
  | { stand: 'veraltet'; pfad: string; geschriebenAm: string; formatVersion: number; abweichend: string[] }
  | { stand: 'unlesbar'; pfad: string; grund: string }

/** Vergleicht die Datei im Ordner mit dem Stand der Library in dieser Instanz. Liest nur. */
export async function pruefeLibraryDatei(provider: LibraryDateiProvider, library: Library): Promise<LibraryDateiStand> {
  let gelesen: GeleseneLibraryDatei | null
  try {
    gelesen = await leseLibraryDatei(provider)
  } catch (error) {
    // Nur Formatfehler sind „unlesbar"; ein Speicherfehler ist kein Befund ueber die Datei.
    if (error instanceof Error && error.name === 'LibraryDateiFehler') {
      return { stand: 'unlesbar', pfad: LIBRARY_DATEI_PFAD, grund: error.message }
    }
    throw error
  }
  if (!gelesen) return { stand: 'fehlt', pfad: LIBRARY_DATEI_PFAD }
  const soll = baueLibraryDatei(library)
  const { geschriebenAm, formatVersion } = gelesen.datei
  if (libraryDateiInhaltGleich(gelesen.datei, soll)) return { stand: 'aktuell', pfad: LIBRARY_DATEI_PFAD, geschriebenAm, formatVersion }
  return { stand: 'veraltet', pfad: LIBRARY_DATEI_PFAD, geschriebenAm, formatVersion, abweichend: abweichendeBereiche(gelesen.datei, soll) }
}
