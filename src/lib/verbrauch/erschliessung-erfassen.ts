/**
 * @fileoverview Verbrauch der Erschliessung erfassen (Welle K4).
 *
 * EINE Stelle fuer alle Wege: Jede Antwort und jeder Rueckruf des Secretary,
 * dessen Anfrage Library UND Job als Kennung trug (`korrelation.ts`), wird je
 * Job und Schritt abgelegt. Fragen tragen keinen Job und sind nicht gemeint —
 * ihr Verbrauch steht im Fragen-Log.
 *
 * Fehlt der Block `usage` (aelterer Secretary), entsteht ein Eintrag „ohne
 * Angabe" — kein geschaetzter Wert. Scheitert das Speichern, laeuft die
 * Erschliessung weiter; der Fehler steht mit Job und Schritt im Log.
 */

import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import { dekodiereQuellKennung } from '@/lib/secretary/korrelation'
import { speichereVerbrauchAufruf } from '@/lib/repositories/erschliessung-verbrauch-repo'
import { aufrufAusSecretary, aufrufOhneAngabe, type VerbrauchSchritt } from './erschliessung-typen'

const schrittKontext = new AsyncLocalStorage<VerbrauchSchritt>()

/**
 * Fuehrt `fn` aus; Aufrufe an den Secretary darin zaehlen zu `schritt`.
 *
 * Noetig, wo der Endpunkt den Schritt nicht verraet: Die Uebersetzung nutzt
 * dieselbe Route wie die Transformation, Beziehungen und Ueberschneidungs-
 * Bericht dieselbe wie eine Frage.
 */
export function mitVerbrauchsSchritt<T>(schritt: VerbrauchSchritt, fn: () => Promise<T>): Promise<T> {
  return schrittKontext.run(schritt, fn)
}

interface Kennungen {
  libraryId: string
  jobId: string
  sourceItemId: string | null
}

/** Library und Job aus den gesendeten Kopfzeilen; `null`, wenn der Aufruf zu keinem Job gehoert. */
export function kennungenAusKopfzeilen(kopfzeilen: Record<string, string> | undefined): Kennungen | null {
  const libraryId = kopfzeilen?.['X-Library-Id']
  const jobId = kopfzeilen?.['X-Job-Id']
  if (!libraryId || !jobId) return null
  const quelle = kopfzeilen?.['X-Source-Item-Id']
  return { libraryId, jobId, sourceItemId: quelle ? dekodiereQuellKennung(quelle).id : null }
}

/**
 * Legt den Verbrauch eines Aufrufs ab.
 *
 * @param antwort geparste JSON-Antwort bzw. Rueckruf-Body des Secretary
 * @param standardSchritt Schritt, wenn kein `mitVerbrauchsSchritt` aktiv ist
 */
export async function erfasseVerbrauch(kennungen: Kennungen | null, antwort: unknown, standardSchritt: VerbrauchSchritt): Promise<void> {
  if (!kennungen) return
  const schritt = schrittKontext.getStore() ?? standardSchritt
  if (schritt === 'nicht_zugeordnet') {
    console.warn(`[verbrauch] Aufruf in Job ${kennungen.jobId} ist keinem Schritt zugeordnet (mitVerbrauchsSchritt fehlt)`)
  }
  const zeit = new Date().toISOString()
  try {
    // Ohne Block gibt es keine Kennung des Laufs: eine eigene, damit der Aufruf zaehlbar bleibt.
    const aufruf = aufrufAusSecretary(antwort, zeit) ?? aufrufOhneAngabe(`ohne-angabe:${randomUUID()}`, zeit)
    await speichereVerbrauchAufruf({ ...kennungen, schritt }, aufruf)
  } catch (error) {
    console.error(`[verbrauch] Verbrauch von Job ${kennungen.jobId}, Schritt ${schritt}, nicht gespeichert:`, error instanceof Error ? error.message : String(error))
  }
}

/**
 * Wie `erfasseVerbrauch`, liest den Body aus einer Kopie der Antwort — der
 * Aufrufer kann die Antwort danach unveraendert lesen. Auch Fehlerantworten
 * (HTTP 4xx) tragen den Block: ein gescheiterter Aufruf hat gekostet.
 */
export async function erfasseVerbrauchAusAntwort(res: Response, kopfzeilen: Record<string, string> | undefined, standardSchritt: VerbrauchSchritt): Promise<void> {
  const kennungen = kennungenAusKopfzeilen(kopfzeilen)
  if (!kennungen) return
  if (!(res.headers.get('content-type') ?? '').includes('json')) return
  let body: unknown
  try {
    body = await res.clone().json()
  } catch (error) {
    console.error(`[verbrauch] Antwort zu Job ${kennungen.jobId} nicht lesbar:`, error instanceof Error ? error.message : String(error))
    return
  }
  await erfasseVerbrauch(kennungen, body, standardSchritt)
}
