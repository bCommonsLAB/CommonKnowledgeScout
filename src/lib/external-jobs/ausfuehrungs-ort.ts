/**
 * @fileoverview Wer den Secretary fuer einen Auftrag ruft (Welle H4b).
 *
 * - `diese-instanz`: die Library liegt in der eigenen Datenbank. Der Weg der
 *   Start-Route bleibt unveraendert (Rueckruf des Secretary, auf dem Desktop
 *   der direkte Weg mit Abholen). Das ist jede Library einer Web-Instanz.
 * - `geraet`: die Library liegt an einer verbundenen Web-Instanz, der Auftrag
 *   in der Datenbank dieses Geraets (angelegt nur nach
 *   `pruefeAuftragAufDemGeraet`). Das Geraet ruft den Secretary mit einem
 *   Ticket der Web-Instanz oder dem eigenen Secretary
 *   (`geraet-auftrag-ausfuehren.ts`).
 *
 * Die Start-Route fragt hier, nie den Datenort selbst.
 */
import 'server-only'
import { waehleUmsetzung, type WebInstanzOrt } from '@/lib/db/umsetzung'

export type AusfuehrungsOrt = { art: 'diese-instanz' } | { art: 'geraet'; ort: WebInstanzOrt }

const DIESE_INSTANZ: AusfuehrungsOrt = Object.freeze({ art: 'diese-instanz' })

export function ausfuehrungsOrt(libraryId: string): Promise<AusfuehrungsOrt> {
  return waehleUmsetzung<AusfuehrungsOrt>(
    {
      mongodb: () => DIESE_INSTANZ,
      postgres: () => DIESE_INSTANZ,
      webInstanz: (ort) => ({ art: 'geraet', ort }),
    },
    { libraryId },
  )
}
