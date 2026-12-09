/**
 * @fileoverview Audio und Video mit Ticket: Ergebnis des Secretary-Auftrags als Rueckruf (Welle H4b-3).
 *
 * Seit Secretary-Welle T1b laufen `/api/audio/process` und
 * `/api/video/process` mit Ticket als Auftrag (202, `job.id`,
 * `abholschluessel`) statt synchron (`docs/tickets-web-instanz.md` §3,
 * „Audio und Video mit Ticket“). Teile gibt es keine; das ganze Ergebnis
 * steht in der Status-Antwort:
 *
 *   data.results.structured_data = die Antwort der synchronen Route
 *   ({ status: "success", data: { transcription: { text, segments }, … } })
 *
 * Darum bildet dieselbe Zuordnung wie im synchronen Weg den Rueckruf
 * (`mapSyncResponseToCallbackBody`); die Rueckruf-Route sieht keinen
 * Unterschied. Fehlt `structured_data`, meldet sie einen Fehler oder kommen
 * doch Teile, wirft das laut.
 */
import { mapSyncResponseToCallbackBody } from './offline-callback'
import type { AbholErgebnis } from './secretary-auftrag-abholen'

/** Auftragsarten, deren Ergebnis ganz im Status steht. */
export const MEDIEN_AUFTRAGSARTEN: ReadonlySet<string> = new Set(['audio', 'video'])

export function medienErgebnisAlsRueckruf(
  abholung: AbholErgebnis,
  secretaryJobId: string,
  jobType: string,
): Record<string, unknown> {
  if (!MEDIEN_AUFTRAGSARTEN.has(jobType)) {
    throw new Error(`Auftrag ${secretaryJobId}: „${jobType}“ ist kein Audio- oder Video-Auftrag.`)
  }
  if (abholung.teile.length > 0) {
    const pfade = abholung.teile.map((t) => t.pfad).join(', ')
    throw new Error(`Auftrag ${secretaryJobId} (${jobType}) nennt Teile zum Abholen (${pfade}); bei Audio und Video gibt es keine.`)
  }
  const results = abholung.daten.results
  const sd = results !== null && typeof results === 'object' ? (results as { structured_data?: unknown }).structured_data : undefined
  if (sd === null || typeof sd !== 'object' || Array.isArray(sd)) {
    throw new Error(`Auftrag ${secretaryJobId} ist fertig, nennt aber kein Ergebnis (results.structured_data fehlt).`)
  }
  const antwort = sd as Record<string, unknown>
  if (antwort.status === 'error') {
    throw new Error(`Auftrag ${secretaryJobId} meldet im Ergebnis einen Fehler: ${JSON.stringify(antwort.error ?? null)}`)
  }
  if (antwort.data === null || typeof antwort.data !== 'object') {
    throw new Error(`Auftrag ${secretaryJobId} ist fertig, das Ergebnis hat aber keinen Block „data“.`)
  }
  return mapSyncResponseToCallbackBody(antwort, jobType)
}
