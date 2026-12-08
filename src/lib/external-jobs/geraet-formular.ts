/**
 * @fileoverview Formular eines Geraete-Auftrags fuer den Secretary (Welle H4b).
 *
 * Das Geraet schickt dieselben Felder wie die Start-Route im direkten Weg
 * (`prepareSecretaryRequest` mit `offlineMode`: ohne `callback_url`, mit
 * Audio-Kontext, `useCache` aus dem Auftrag, bei „intern“ also `false`).
 * Damit es keine zweite Fassung der Felder gibt, baut diese Datei das
 * Formular mit `prepareSecretaryRequest` und nimmt davon nur Pfad und Felder.
 *
 * Adresse und Schluessel kennt das Geraet an dieser Stelle nicht (Ticket oder
 * eigener Secretary kommen erst in `secretaryVomGeraet`). Die Funktion gibt
 * darum eine Platzhalter-Adresse unter `.invalid` (RFC 6761, nie aufloesbar)
 * und einen Platzhalter-Schluessel mit; beide verlassen diese Datei nicht:
 * Die Kopfzeilen werden verworfen, von der Adresse bleibt nur der Pfad.
 */
import 'server-only'
import { istTicketRoute, type TicketRoute } from '@/lib/geraete/secretary-ticket-format'
import type { ExternalJob } from '@/types/external-job'
import type { AudioJobContext } from './audio-context'
import type { GeraetDatei } from './secretary-geraet-anfrage'
import { prepareSecretaryRequest } from './secretary-request'

const PLATZHALTER_ADRESSE = 'https://secretary.geraet.invalid'
const PLATZHALTER_SCHLUESSEL = 'platzhalter-wird-nicht-gesendet'

/** Felder, die im direkten Weg nie vorkommen duerfen (das Geraet holt selbst ab). */
const RUECKRUF_FELDER = ['callback_url', 'callback_token']

export interface GeraetFormular {
  pfad: TicketRoute
  felder: Record<string, string>
  datei: GeraetDatei
}

export async function geraetFormular(job: ExternalJob, file: File, audioContext?: AudioJobContext): Promise<GeraetFormular> {
  const { url, formData } = prepareSecretaryRequest(job, file, '', '', {
    offlineMode: true,
    overrideBaseUrl: PLATZHALTER_ADRESSE,
    overrideApiKey: PLATZHALTER_SCHLUESSEL,
    audioContext,
  })
  const pfad = new URL(url).pathname
  if (!istTicketRoute(pfad)) {
    throw new Error(`Für Aufträge der Art „${job.job_type}“ (${pfad}) ruft dieses Gerät den Secretary nicht.`)
  }
  const felder: Record<string, string> = {}
  let datei: GeraetDatei | undefined
  for (const [name, wert] of formData.entries()) {
    if (name === 'file' && typeof wert !== 'string') {
      datei = { name: wert.name || file.name, typ: wert.type || file.type, inhalt: new Uint8Array(await wert.arrayBuffer()) }
      continue
    }
    if (typeof wert !== 'string') throw new Error(`Formularfeld „${name}“ ist keine Zeichenkette; das Gerät sendet nur die Datei als Block.`)
    if (RUECKRUF_FELDER.includes(name)) throw new Error(`Formularfeld „${name}“ hat im direkten Weg nichts zu suchen.`)
    felder[name] = wert
  }
  if (!datei) throw new Error(`Das Formular für ${pfad} enthält keine Datei.`)
  return { pfad, felder, datei }
}
