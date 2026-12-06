/**
 * @fileoverview Kopie eines gerade abgelegten Website-Bilds in den Ordner (ADR 0015, Stufe 2).
 *
 * @description
 * `bild_veroeffentlichen` und die Einstellungs-Maske legen Website-Bilder in
 * die Medienablage; danach liegt die Kopie unter
 * `.knowledgescout/medien/website/images/<name>`. Scheitert das, bleibt das
 * Ablegen gueltig; das Ergebnis nennt den Grund, `verzeichnis_pruefen`
 * (`medienPruefen`) zeigt den Abstand. Bilder mit Bereich (Wizard) zieht der
 * Ingest des Dokuments nach (`verzeichnis-nachziehen.ts`), nicht das Hochladen:
 * Der Wizard schreibt bei der Erfassung nicht in den Ziel-Ordner (ADR 0004).
 *
 * @module library/medien-nachziehen
 */

import { FileLogger } from '@/lib/debug/logger'
import { getServerProvider } from '@/lib/storage/server-provider'
import { MEDIEN_PFAD } from './medien/adressen'
import { legeMedienDateiAb, type MedienOrdnerProvider } from './medien/ordner'

export type MedienKopie =
  | { geschrieben: true; aktion: 'abgelegt' | 'ersetzt' | 'vorhanden'; pfad: string }
  | { geschrieben: false; pfad: string; fehler: string }

/** Wirft nicht: Das Ergebnis geht in die Antwort des Aufrufers. */
export async function websiteBildKopieAblegen(args: {
  userEmail: string
  libraryId: string
  dateiname: string
  buffer: Buffer
  contentType: string
  /** true = vorhandene Kopie ersetzen (das Bild in der Ablage wurde ersetzt). */
  ersetzen: boolean
  provider?: MedienOrdnerProvider
}): Promise<MedienKopie> {
  const pfad = `website/images/${args.dateiname}`
  try {
    const provider = args.provider ?? (await getServerProvider(args.userEmail, args.libraryId))
    const aktion = await legeMedienDateiAb({ provider, pfad, buffer: args.buffer, contentType: args.contentType, ersetzen: args.ersetzen })
    return { geschrieben: true, aktion, pfad: `${MEDIEN_PFAD}/${pfad}` }
  } catch (error) {
    const fehler = error instanceof Error ? error.message : String(error)
    FileLogger.warn('medien-nachziehen', 'Kopie des Website-Bilds nicht im Ordner abgelegt', { libraryId: args.libraryId, pfad, fehler })
    return { geschrieben: false, pfad: `${MEDIEN_PFAD}/${pfad}`, fehler }
  }
}
