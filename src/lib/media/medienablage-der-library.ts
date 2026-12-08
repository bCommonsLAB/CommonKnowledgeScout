/**
 * @fileoverview Medienablage nur fuer Libraries der eigenen Datenbank (Welle H4b).
 *
 * Die Medienablage dieser Instanz (`createMediaStore`) ist auf dem Geraet ein
 * lokaler Ordner. Fuer eine verbundene Library waeren Adressen dort fuer die
 * Web-Instanz und alle anderen Helfer unerreichbar: Ein Bild „ginge hoch“ und
 * waere doch verloren. Darum wirft jeder Upload in die Medienablage fuer eine
 * Library an einer Web-Instanz laut.
 *
 * Welle H4b-2: Bilder oeffentlicher Dateien gehen ueber `medien.bildHochladen`
 * in die Medienablage der Web-Instanz (`bild-ablage-der-library.ts`); die
 * Aufrufer fragen dort vorher. Was sonst in die Ablage wollte (PDF, Text,
 * andere Dateien), bleibt hier laut gesperrt.
 *
 * Interne Dateien (E16) erreichen diese Stelle nicht: Ihre Bilder bleiben im
 * Twin-Ordner, also im Ordner bei den Helfern (F2, F3).
 */
import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung'

export async function verlangeMedienablageDieserInstanz(libraryId: string, was: string): Promise<void> {
  const pruefung = await waehleUmsetzung<string | null>(
    {
      mongodb: () => null,
      postgres: () => null,
      webInstanz: (ort) =>
        `${was}: Die Library ${libraryId} liegt an der Web-Instanz ${ort.adresse}. In ihre Medienablage lädt dieses ` +
        'Gerät nur Bilder öffentlicher Dateien (H4b-2); die Ablage dieses Geräts erreicht sonst niemand. Bitte diese ' +
        'Datei in der Web-Instanz im Browser verarbeiten oder Freigabe „intern“ wählen (dann bleibt alles im Ordner).',
    },
    { libraryId },
  )
  if (pruefung !== null) throw new Error(pruefung)
}
