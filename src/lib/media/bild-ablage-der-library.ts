/**
 * @fileoverview Wohin ein Bild einer Library geht: Ablage dieser Instanz oder der Web-Instanz (Welle H4b-2).
 *
 * Fuer Libraries der eigenen Datenbank (jede Web-Instanz, Desktop offline)
 * aendert sich nichts: `diese-instanz`, die Aufrufer laden wie bisher selbst.
 * Fuer eine verbundene Library waere die Ablage des Geraets fuer alle anderen
 * unerreichbar; ein Bild geht dann ueber den Fern-Aufruf
 * `medien.bildHochladen` in die Medienablage der Web-Instanz, die den Pfad
 * setzt (`verbindung/bild-an-web-instanz.ts`).
 *
 * Nur Bilder: Alles andere fuer die Medienablage (PDF, Text, Website-Bilder)
 * bleibt fuer verbundene Libraries laut gesperrt (`verlangeMedienablageDieserInstanz`).
 * Die Freigabe je Datei (E16) entscheiden die Aufrufer vorher; interne
 * Dateien kommen hier nicht an.
 */
import 'server-only'
import { datenortDerLibrary } from '@/lib/db/datenort'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import type { BildBereich } from '@/lib/geraete/medien-bild-format'
import { blobContentType } from './content-type'

export type BildAblage = { art: 'diese-instanz' } | { art: 'web-instanz'; ort: WebInstanzOrt }

/**
 * Fragt nur den Datenort, nicht die Datenhaltung (`KS_DB_MODE`): Die Weiche
 * steht vor jedem Bild-Upload, und dort galt bisher keine Bedingung an den Modus.
 */
export async function bildAblageDerLibrary(libraryId: string): Promise<BildAblage> {
  // Dynamisch wie in `umsetzung.ts`: Auf der Web-Instanz gibt es keine Verbindung, der Aufruf kehrt sofort zurueck.
  await (await import('@/lib/verbindung/datenort-merken')).stelleDatenortBereit()
  const ort = datenortDerLibrary(libraryId)
  switch (ort.art) {
    case 'eigene-datenbank':
      return { art: 'diese-instanz' }
    case 'web-instanz':
      return { art: 'web-instanz', ort: { adresse: ort.adresse, libraryId } }
    default: {
      const unbekannt: never = ort
      throw new Error(`Unbekannter Datenort: ${JSON.stringify(unbekannt)}`)
    }
  }
}

export interface BildFuerAblage {
  quelle: string
  bereich: BildBereich
  /** Dateiname oder Endung; bestimmt den Inhaltstyp, wenn `mimeType` fehlt. */
  endung: string
  mimeType?: string
  inhalt: Buffer
  name: string
}

/** Laedt ein Bild einer verbundenen Library an die Web-Instanz; gibt die Adresse dort zurueck. */
export async function bildAnWebInstanzLaden(ort: WebInstanzOrt, bild: BildFuerAblage): Promise<string> {
  // Dynamisch: Die Leitung liest die verschluesselte Ablage der App; auf der Web-Instanz gibt es keine.
  const { bildAnWebInstanz } = await import('@/lib/verbindung/bild-an-web-instanz')
  const antwort = await bildAnWebInstanz(ort, {
    quelle: bild.quelle,
    bereich: bild.bereich,
    inhaltsTyp: blobContentType(bild.endung, bild.mimeType),
    inhalt: bild.inhalt,
    name: bild.name,
  })
  return antwort.adresse
}
