/**
 * @fileoverview Medien im Ingest einer verbundenen Library (Welle H4b-4).
 *
 * Der Ingest laedt Medien fuer die Lesersicht hoch: Bilder (Medienfelder,
 * Twin-Bilder, einzeln freigegebene Bilder interner Dateien), das Original-PDF,
 * PDF-Anhaenge und Untertitel-Texte. Auf dem Geraet, fuer eine Library an
 * einer Web-Instanz, laege die Ablage des Geraets fuer alle anderen ausser
 * Reichweite (H4b-2). Darum:
 *
 * - Bilder gehen ueber `medien.bildHochladen` in die Medienablage der
 *   Web-Instanz (dieselbe Weiche wie `image-processor.ts`).
 * - Alles andere (PDF, Text) hat keinen Weg an die Web-Instanz. Es wird nicht
 *   hochgeladen; der Wert bleibt ein Dateiname, und jede Stelle wird vermerkt.
 *   Der Ingest meldet die Liste am Ende in Protokoll und Trace
 *   (`geraet_medien_nicht_hochgeladen`), nie still.
 *
 * Fuer Libraries dieser Instanz (`diese-instanz`) aendert sich nichts: Die
 * Funktionen geben `undefined` bzw. `false` zurueck, der Aufrufer laedt wie bisher.
 */
import 'server-only'
import { bildAblageDerLibrary, bildAnWebInstanzLaden, type BildAblage, type BildFuerAblage } from '@/lib/media/bild-ablage-der-library'

export interface IngestMedienWeiche {
  ablage: BildAblage
  /** Medien, die auf dem Geraet nicht in eine Medienablage gingen (Feld oder Dateiname). */
  nichtHochgeladen: string[]
}

export async function ingestMedienWeiche(libraryId: string): Promise<IngestMedienWeiche> {
  return { ablage: await bildAblageDerLibrary(libraryId), nichtHochgeladen: [] }
}

/** Laedt ein Bild an die Web-Instanz und gibt die Adresse dort zurueck; `undefined` = der Aufrufer laedt selbst. */
export async function bildUeberWeiche(w: IngestMedienWeiche, bild: BildFuerAblage): Promise<string | undefined> {
  if (w.ablage.art !== 'web-instanz') return undefined
  return bildAnWebInstanzLaden(w.ablage.ort, bild)
}

/**
 * `true`: Nicht-Bild auf dem Geraet — nicht hochladen, der Aufrufer laesst den
 * Wert stehen; die Stelle ist vermerkt. `false`: wie bisher hochladen.
 */
export function nichtBildGesperrt(w: IngestMedienWeiche, was: string): boolean {
  if (w.ablage.art !== 'web-instanz') return false
  w.nichtHochgeladen.push(was)
  return true
}

/** Klartext fuer Protokoll und Trace; `null`, wenn nichts liegen blieb. */
export function meldungNichtHochgeladen(w: IngestMedienWeiche): string | null {
  if (w.ablage.art !== 'web-instanz' || w.nichtHochgeladen.length === 0) return null
  return (
    `Nicht in die Medienablage der Web-Instanz ${w.ablage.ort.adresse} geladen (nur Bilder gehen vom Gerät dorthin): ` +
    `${w.nichtHochgeladen.join(', ')}. In der Lesersicht bleiben dort Dateinamen; Original und Anhänge einer ` +
    'Büro-Library veröffentlicht die Web-Instanz noch nicht (Plan offline-desktop, H4b-4).'
  )
}
