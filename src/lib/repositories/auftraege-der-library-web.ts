/**
 * @fileoverview Dritte Umsetzung der Auftraege einer Library: ueber die Web-Instanz (Welle H4).
 *
 * Fuer eine verbundene Library liegen die Auftraege an der Web-Instanz; ihr
 * Worker fuehrt sie mit ihrem Secretary aus. Das Geraet liest sie und steuert
 * sie (abbrechen, neu einreihen) ueber die Fern-Route; die Web-Instanz prueft
 * je Aufruf Lesen bzw. Mitgestalten und gibt nur Auftraege der Person des
 * Geraete-Schluessels heraus. Darum geht die Adresse der Person nicht mit:
 * `userEmail` ist auf dem Geraet die lokale Person und wird nicht gesendet.
 *
 * Ein Auftrag kommt ohne Geheimnisse und ohne Lauf-Parameter ueber die
 * Leitung (`src/lib/geraete/fern-auftrag-leitung.ts`). Das Pflichtfeld
 * `jobSecretHash` bleibt darum leer: Das Geraet prueft keine Rueckrufe des
 * Secretary fuer diese Auftraege; die gehen an die Web-Instanz.
 */

import 'server-only'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { alsListe, alsObjektOderNull, fernLesen, fernSchreiben, WebInstanzFehler } from '@/lib/verbindung/fern-lesen'
import type { ExternalJob, ExternalJobStatus } from '@/types/external-job'
import { STEUER_ERGEBNISSE, type AuftraegeDerLibrary, type SteuerErgebnis } from './auftraege-der-library-typen'

/** Das Geheimnis eines Auftrags bleibt an der Web-Instanz (siehe Kopf der Datei). */
const GEHEIMNIS_BLEIBT_AN_DER_WEB_INSTANZ = ''

const STATUS: ReadonlySet<string> = new Set<ExternalJobStatus>(['queued', 'running', 'completed', 'failed', 'pending-storage'])

function alsAuftrag(roh: unknown, aufruf: string): ExternalJob {
  const o = alsObjektOderNull<Record<string, unknown>>(roh, aufruf)
  if (!o || typeof o.jobId !== 'string' || typeof o.status !== 'string' || !STATUS.has(o.status)) {
    throw new WebInstanzFehler('fehler', `Antwort der Web-Instanz auf „${aufruf}“ ist kein Auftrag.`)
  }
  return { ...(o as unknown as ExternalJob), jobSecretHash: GEHEIMNIS_BLEIBT_AN_DER_WEB_INSTANZ }
}

function alsAuftragOderNull(roh: unknown, aufruf: string): ExternalJob | null {
  return roh === null ? null : alsAuftrag(roh, aufruf)
}

function alsSteuerErgebnis(roh: unknown, aufruf: string): SteuerErgebnis {
  const o = alsObjektOderNull<{ ok?: unknown; ergebnis?: unknown; status?: unknown }>(roh, aufruf)
  const ergebnis = o?.ergebnis
  const status = o?.status
  if (!o || o.ok !== true || typeof ergebnis !== 'string' || !STEUER_ERGEBNISSE.has(ergebnis as SteuerErgebnis['ergebnis'])) {
    throw new WebInstanzFehler('fehler', `Antwort der Web-Instanz auf „${aufruf}“ bestätigt das Steuern nicht.`)
  }
  if (status !== null && (typeof status !== 'string' || !STATUS.has(status))) {
    throw new WebInstanzFehler('fehler', `Antwort der Web-Instanz auf „${aufruf}“ nennt einen unbekannten Status.`)
  }
  return { ergebnis: ergebnis as SteuerErgebnis['ergebnis'], status: status as ExternalJobStatus | null }
}

export function webAuftraege(ort: WebInstanzOrt): AuftraegeDerLibrary {
  return {
    async liste(_userEmail, filter, seite) {
      const roh = alsObjektOderNull<{ items?: unknown; total?: unknown }>(
        await fernLesen(ort, 'auftraege.liste', { ...filter, skip: seite.skip, limit: seite.limit }),
        'auftraege.liste',
      )
      if (!roh || typeof roh.total !== 'number') throw new WebInstanzFehler('fehler', 'Antwort der Web-Instanz auf „auftraege.liste“ hat keine Gesamtzahl.')
      return { items: alsListe<unknown>(roh.items, 'auftraege.liste').map((j) => alsAuftrag(j, 'auftraege.liste')), total: roh.total }
    },
    async holen(_userEmail, jobId) {
      return alsAuftragOderNull(await fernLesen(ort, 'auftraege.lesen', { jobId }), 'auftraege.lesen')
    },
    async zaehleNachStatus(_userEmail, filter) {
      const roh = alsObjektOderNull<Record<string, unknown>>(await fernLesen(ort, 'auftraege.zaehlen', { ...filter }), 'auftraege.zaehlen')
      if (!roh || !Object.values(roh).every((w) => typeof w === 'number')) {
        throw new WebInstanzFehler('fehler', 'Antwort der Web-Instanz auf „auftraege.zaehlen“ sind keine Zahlen.')
      }
      return roh as Record<string, number>
    },
    async batchNamen() {
      const namen = alsListe<unknown>(await fernLesen(ort, 'auftraege.batchNamen'), 'auftraege.batchNamen')
      if (!namen.every((n) => typeof n === 'string')) throw new WebInstanzFehler('fehler', 'Antwort der Web-Instanz auf „auftraege.batchNamen“ sind keine Namen.')
      return namen as string[]
    },
    async aeltesteWartende(_userEmail, filter) {
      const roh = alsObjektOderNull<{ zeit?: unknown }>(await fernLesen(ort, 'auftraege.aeltesteWartende', { ...filter }), 'auftraege.aeltesteWartende')
      const zeit = roh?.zeit
      if (zeit !== null && !(zeit instanceof Date)) throw new WebInstanzFehler('fehler', 'Antwort der Web-Instanz auf „auftraege.aeltesteWartende“ ist kein Zeitpunkt.')
      return zeit
    },
    async neuester(_userEmail, suche) {
      return alsAuftragOderNull(await fernLesen(ort, 'auftraege.neuester', { ...suche }), 'auftraege.neuester')
    },
    async abbrechen(_userEmail, jobId) {
      // `wo` setzt die Web-Instanz selbst (verbundenes Geraet mit Kennung).
      return alsSteuerErgebnis(await fernSchreiben(ort, 'auftraege.abbrechen', { jobId }), 'auftraege.abbrechen')
    },
    async neuEinreihen(_userEmail, jobId) {
      return alsSteuerErgebnis(await fernSchreiben(ort, 'auftraege.neuEinreihen', { jobId }), 'auftraege.neuEinreihen')
    },
  }
}
