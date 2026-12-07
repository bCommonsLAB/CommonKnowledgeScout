/**
 * @fileoverview Verbrauch der Erschliessung (Welle K4), Fassade der Domaene.
 *
 * Die Daten liegen je nach `KS_DB_MODE` in MongoDB (Sammlung
 * `erschliessung_verbrauch__<libraryId>`) oder PostgreSQL/PGlite (Tabelle
 * `erschliessung_verbrauch`, Welle P1; Schnittstelle `erschliessung-verbrauch-speicher.ts`).
 * Ein Eintrag je Job und Schritt.
 * Eigene Sammlung, weil Job-Dokumente aufgeraeumt werden. Jeder Aufruf an den
 * Secretary haengt als Eintrag in `aufrufe`; Summen werden beim Lesen
 * gebildet (`summiereAufrufe`), damit parallele Aufrufe eines Schritts sich
 * keine Summe ueberschreiben.
 *
 * Idempotent je `jobId` + `schritt` + `prozessId`: Der `process_id` des
 * Secretary ist je Lauf eindeutig. Ein doppelt zugestellter Rueckruf wird
 * erkannt und nicht zweimal gezaehlt; ein wiederholter Lauf desselben Jobs
 * traegt eine neue Kennung und zaehlt — er hat auch gekostet.
 */

import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import type { VerbrauchAufruf, VerbrauchHerkunft, VerbrauchSchritt } from '@/lib/verbrauch/erschliessung-typen'
import type { VerbrauchHochrechnung } from '@/lib/verbrauch/hochrechnung-typen'
import { mongoErschliessungVerbrauch } from './erschliessung-verbrauch-mongo'
import { sqlErschliessungVerbrauch } from './erschliessung-verbrauch-sql'
import { webErschliessungVerbrauch } from './erschliessung-verbrauch-web'
import type { ErschliessungVerbrauchSpeicher, VerbrauchAuswertungsEintrag } from './erschliessung-verbrauch-speicher'

export { getErschliessungVerbrauchCollectionName } from './erschliessung-verbrauch-mongo'

export interface ErschliessungVerbrauchDocument {
  _id?: string
  libraryId: string
  jobId: string
  schritt: VerbrauchSchritt
  /** Quelldatei im Speicher der Library; `null`, wenn der Aufruf keine nannte. */
  sourceItemId: string | null
  herkunft: VerbrauchHerkunft
  /** Nur bei `hochgerechnet`: der Nachtrag-Lauf, aus dem der Eintrag stammt (K5). */
  nachtragLauf?: string
  /** Nur bei `hochgerechnet`: Menge, Preis je Einheit und Stichprobe der Schaetzung; `aufrufe` ist dann leer. */
  hochrechnung?: VerbrauchHochrechnung
  /** Zeit des letzten Aufrufs. */
  zeit: string
  aufrufe: VerbrauchAufruf[]
  createdAt: string
  updatedAt: string
}

export interface VerbrauchSchluessel {
  libraryId: string
  jobId: string
  schritt: VerbrauchSchritt
  sourceItemId: string | null
}

/**
 * Umsetzung fuer die Library: nach `KS_DB_MODE` (MongoDB oder SQL), fuer eine
 * verbundene Library ueber ihre Web-Instanz (Welle H3: nur Anhaengen; die
 * Auswertung bleibt dort).
 */
export function erschliessungVerbrauchSpeicher(libraryId: string): Promise<ErschliessungVerbrauchSpeicher> {
  return waehleUmsetzung(
    { mongodb: mongoErschliessungVerbrauch, postgres: sqlErschliessungVerbrauch, webInstanz: webErschliessungVerbrauch },
    { libraryId },
  )
}

/**
 * Haengt einen gemessenen Aufruf an den Eintrag von Job und Schritt.
 *
 * @returns `gespeichert`, oder `schon_vorhanden`, wenn dieser `prozessId` am
 *   Eintrag schon steht (doppelt zugestellter Rueckruf).
 */
export async function speichereVerbrauchAufruf(
  schluessel: VerbrauchSchluessel,
  aufruf: VerbrauchAufruf,
): Promise<'gespeichert' | 'schon_vorhanden'> {
  if (!schluessel.libraryId || !schluessel.jobId) throw new Error('Verbrauch speichern: libraryId und jobId sind Pflicht')
  if (!aufruf.prozessId) throw new Error('Verbrauch speichern: prozessId fehlt')
  return (await erschliessungVerbrauchSpeicher(schluessel.libraryId)).haengeAufrufAn(schluessel, aufruf, new Date().toISOString())
}

export interface VerbrauchLesenFilter {
  jobId?: string
  /** ISO-8601, einschliesslich. */
  von?: string
  /** ISO-8601, ausschliesslich. */
  bis?: string
}

/** Eintraege einer Library, neueste zuerst. */
export async function leseErschliessungVerbrauch(
  libraryId: string,
  filter: VerbrauchLesenFilter = {},
  limit = 500,
): Promise<ErschliessungVerbrauchDocument[]> {
  return (await erschliessungVerbrauchSpeicher(libraryId)).lese(libraryId, filter, limit)
}

/** Obergrenze fuer die Auswertung einer ganzen Library; wird sie erreicht, sagt das Ergebnis es. */
export const VERBRAUCH_AUSWERTUNG_MAX = 20000

/**
 * Alle Eintraege einer Library fuer die Auswertung je Schritt (K7), gemessen
 * und hochgerechnet (K5), ohne die Kennung der Quelldatei. `abgeschnitten`
 * heisst: es gibt mehr als die Obergrenze, die Summen sind dann unvollstaendig.
 */
export async function leseErschliessungVerbrauchFuerAuswertung(
  libraryId: string,
): Promise<{ eintraege: VerbrauchAuswertungsEintrag[]; abgeschnitten: boolean }> {
  const eintraege = await (await erschliessungVerbrauchSpeicher(libraryId)).leseFuerAuswertung(libraryId, VERBRAUCH_AUSWERTUNG_MAX + 1)
  return { eintraege: eintraege.slice(0, VERBRAUCH_AUSWERTUNG_MAX), abgeschnitten: eintraege.length > VERBRAUCH_AUSWERTUNG_MAX }
}
