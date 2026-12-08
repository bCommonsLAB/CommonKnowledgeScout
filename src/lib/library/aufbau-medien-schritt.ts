/**
 * @fileoverview Schritt `medien` von `bibliothek_aus_verzeichnis` (ADR 0015, Stufe 2, Entscheid C1).
 *
 * @description
 * Kopien unter `.knowledgescout/medien/` in die Medienablage dieser Instanz
 * (unter der eigenen Library; Vorhandenes bleibt), danach die Adressen in den
 * Einstellungen umschreiben und `library.json` fortschreiben. Ohne Sprachmodell.
 * Kopien interner Dateien (E16, Welle F2) gehen nicht in die Ablage
 * (`nicht-freigegeben`); die Freigabe kommt aus den Twins dieser Instanz
 * (`medien/freigabe-der-kopien.ts`).
 *
 * @module library/aufbau-medien-schritt
 */

import { LibraryService } from '@/lib/services/library-service'
import { bildContentType } from '@/lib/services/website-image-blob'
import type { ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import type { Library } from '@/types/library'
import { erstelleUmschreiber, schreibeWertUm, type MedienUmschreibung } from './aufbau-medien'
import { libraryDateiNachSpeichern, type LibraryDateiErgebnis } from './library-datei-nachziehen'
import { medienAblagen } from './medien/ablage'
import { MEDIEN_PFAD } from './medien/adressen'
import { besitzerDerKopie, freigabeDerKopien } from './medien/freigabe-der-kopien'
import { leseMedienDatei, listeMedienImOrdner, type MedienOrdnerProvider } from './medien/ordner'

/** `nicht-freigegeben` = Kopie einer internen Datei (E16): bleibt nur im Ordner. */
export type MedienDateiStand = 'vorhanden' | 'hochzuladen' | 'hochgeladen' | 'nicht-freigegeben' | 'fehler'

export interface MedienSchrittErgebnis {
  ordner: string
  /** Je Kopie im Ordner; `vorhanden` = liegt schon in der eigenen Ablage. */
  zeilen: Array<{ pfad: string; stand: MedienDateiStand; grund?: string }>
  zaehler: Record<MedienDateiStand, number>
  /**
   * Kopien mit Besitzer, zu denen diese Instanz keinen Twin kennt (frische
   * Instanz vor dem Schritt `twins`): geladen nach der Bestandsregel, weil jede
   * Kopie aus der Medienablage stammt. Sichtbar, damit es nicht still geschieht.
   */
  ohneBekannteFreigabe: number
  /** Adressen in den Einstellungen; pruefend: was umgeschrieben wuerde. */
  einstellungen: MedienUmschreibung & { libraryDatei?: LibraryDateiErgebnis }
}

export async function baueMedienAuf(args: {
  library: Library
  userEmail: string
  provider: MedienOrdnerProvider
  schreiben: boolean
  /** Twins dieser Instanz, fuer die Freigabe der Kopien mit Besitzer. */
  ladeTwins: () => Promise<ShadowTwinDocument[]>
}): Promise<{ ergebnis: MedienSchrittErgebnis; library: Library }> {
  const { library, provider, schreiben } = args
  const imOrdner = await listeMedienImOrdner(provider)
  const ablage = medienAblagen(library.config)
  const freigabe = await freigabeDerKopien([...imOrdner.keys()], args.ladeTwins)
  const zeilen: MedienSchrittErgebnis['zeilen'] = []
  let ohneBekannteFreigabe = 0
  for (const [pfad, datei] of [...imOrdner.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    try {
      const f = freigabe(pfad)
      if (f.art === 'fehler') throw new Error(`Freigabe der Quelle unlesbar — nicht hochgeladen: ${f.grund}`)
      if (f.art === 'freigabe' && f.freigabe === 'intern') {
        zeilen.push({ pfad, stand: 'nicht-freigegeben', grund: 'Kopie einer internen Datei (E16) — bleibt im Ordner, nicht in der Medienablage' })
        continue
      }
      if (f.art === 'unbekannt' && besitzerDerKopie(pfad) !== null) ohneBekannteFreigabe++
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
  const zaehler: Record<MedienDateiStand, number> = { vorhanden: 0, hochzuladen: 0, hochgeladen: 0, 'nicht-freigegeben': 0, fehler: 0 }
  for (const z of zeilen) zaehler[z.stand] += 1

  const umschreiber = erstelleUmschreiber(library, imOrdner, { annehmen: !schreiben })
  const { wert: config, ...einstellungen } = await schreibeWertUm(library.config ?? {}, umschreiber)
  const ergebnis: MedienSchrittErgebnis = { ordner: MEDIEN_PFAD, zeilen, zaehler, ohneBekannteFreigabe, einstellungen }
  if (!schreiben || einstellungen.umgeschrieben === 0) return { ergebnis, library }
  const service = LibraryService.getInstance()
  if (!(await service.updateLibrary(args.userEmail, { ...library, config }))) throw new Error('Umgeschriebene Medien-Adressen nicht gespeichert')
  const geladen = await service.getLibrary(args.userEmail, library.id)
  if (!geladen) throw new Error('Library nach dem Umschreiben der Medien-Adressen nicht mehr lesbar')
  ergebnis.einstellungen.libraryDatei = await libraryDateiNachSpeichern(args.userEmail, library.id)
  return { ergebnis, library: geladen }
}
