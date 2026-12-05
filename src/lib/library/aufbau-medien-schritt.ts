/**
 * @fileoverview Schritt `medien` von `bibliothek_aus_verzeichnis` (ADR 0015, Stufe 2, Entscheid C1).
 *
 * @description
 * Kopien unter `.knowledgescout/medien/` in die Medienablage dieser Instanz
 * (unter der eigenen Library; Vorhandenes bleibt), danach die Adressen in den
 * Einstellungen umschreiben und `library.json` fortschreiben. Ohne Sprachmodell.
 *
 * @module library/aufbau-medien-schritt
 */

import { LibraryService } from '@/lib/services/library-service'
import { bildContentType } from '@/lib/services/website-image-blob'
import type { Library } from '@/types/library'
import { erstelleUmschreiber, schreibeWertUm, type MedienUmschreibung } from './aufbau-medien'
import { libraryDateiNachSpeichern, type LibraryDateiErgebnis } from './library-datei-nachziehen'
import { medienAblagen } from './medien/ablage'
import { MEDIEN_PFAD } from './medien/adressen'
import { leseMedienDatei, listeMedienImOrdner, type MedienOrdnerProvider } from './medien/ordner'

export type MedienDateiStand = 'vorhanden' | 'hochzuladen' | 'hochgeladen' | 'fehler'

export interface MedienSchrittErgebnis {
  ordner: string
  /** Je Kopie im Ordner; `vorhanden` = liegt schon in der eigenen Ablage. */
  zeilen: Array<{ pfad: string; stand: MedienDateiStand; grund?: string }>
  zaehler: Record<MedienDateiStand, number>
  /** Adressen in den Einstellungen; pruefend: was umgeschrieben wuerde. */
  einstellungen: MedienUmschreibung & { libraryDatei?: LibraryDateiErgebnis }
}

export async function baueMedienAuf(args: {
  library: Library
  userEmail: string
  provider: MedienOrdnerProvider
  schreiben: boolean
}): Promise<{ ergebnis: MedienSchrittErgebnis; library: Library }> {
  const { library, provider, schreiben } = args
  const imOrdner = await listeMedienImOrdner(provider)
  const ablage = medienAblagen(library.config)
  const zeilen: MedienSchrittErgebnis['zeilen'] = []
  for (const [pfad, datei] of [...imOrdner.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    try {
      const { store, ablagePfad } = ablage(pfad, library.id)
      if (await store.exists(ablagePfad)) {
        zeilen.push({ pfad, stand: 'vorhanden' })
        continue
      }
      const contentType = bildContentType(pfad)
      if (!contentType) throw new Error('kein bekanntes Bildformat — nicht hochgeladen')
      if (!schreiben) {
        zeilen.push({ pfad, stand: 'hochzuladen' })
        continue
      }
      await store.uploadBuffer(ablagePfad, await leseMedienDatei(provider, datei), contentType, { cacheControl: 'public, max-age=31536000' })
      zeilen.push({ pfad, stand: 'hochgeladen' })
    } catch (error) {
      // Eine Datei darf den Schritt nicht abbrechen; der Grund steht in der Zeile.
      zeilen.push({ pfad, stand: 'fehler', grund: error instanceof Error ? error.message : String(error) })
    }
  }
  const zaehler: Record<MedienDateiStand, number> = { vorhanden: 0, hochzuladen: 0, hochgeladen: 0, fehler: 0 }
  for (const z of zeilen) zaehler[z.stand] += 1

  const umschreiber = erstelleUmschreiber(library, imOrdner, { annehmen: !schreiben })
  const { wert: config, ...einstellungen } = await schreibeWertUm(library.config ?? {}, umschreiber)
  const ergebnis: MedienSchrittErgebnis = { ordner: MEDIEN_PFAD, zeilen, zaehler, einstellungen }
  if (!schreiben || einstellungen.umgeschrieben === 0) return { ergebnis, library }
  const service = LibraryService.getInstance()
  if (!(await service.updateLibrary(args.userEmail, { ...library, config }))) throw new Error('Umgeschriebene Medien-Adressen nicht gespeichert')
  const geladen = await service.getLibrary(args.userEmail, library.id)
  if (!geladen) throw new Error('Library nach dem Umschreiben der Medien-Adressen nicht mehr lesbar')
  ergebnis.einstellungen.libraryDatei = await libraryDateiNachSpeichern(args.userEmail, library.id)
  return { ergebnis, library: geladen }
}
