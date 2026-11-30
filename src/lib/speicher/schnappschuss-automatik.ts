/**
 * @fileoverview Monatlicher Speicher-Schnappschuss ohne eigenen Zeitplaner
 * (Welle K6): Der Jobs-Worker ruft `schnappschussBeiBedarf()` in seinem Takt.
 *
 * Geprueft wird hoechstens einmal je Stunde und Prozess. Hat der laufende
 * Monat noch keinen Schnappschuss, wird einer genommen — der erste Takt eines
 * neuen Monats nimmt ihn also. Idempotent je Monat: laufen mehrere Prozesse,
 * gewinnt einer (eindeutiger Kopf je Monat).
 *
 * Abschalten: `SPEICHER_SCHNAPPSCHUSS_AUTO=false`. Dann gibt es nur den Knopf
 * des Admins. Die Funktion wirft nie; ein Fehler steht im Protokoll und der
 * Monat bleibt ohne Schnappschuss, bis die naechste Pruefung gelingt.
 */

import { FileLogger } from '@/lib/debug/logger'
import { leseSchnappschussKopf } from '@/lib/repositories/speicher-schnappschuss-repo'
import { aktuellerMonat } from '@/lib/verbrauch/rechnen'
import { nimmSchnappschuss } from './schnappschuss-nehmen'

export const PRUEF_ABSTAND_MS = 60 * 60 * 1000

export type AutomatikStatus = 'abgeschaltet' | 'gedrosselt' | 'vorhanden' | 'genommen' | 'fehler'

let naechstePruefung = 0

/** Nur fuer Tests: die Drossel zuruecksetzen. */
export function automatikZuruecksetzen(): void {
  naechstePruefung = 0
}

export function automatikAn(wert: string | undefined = process.env.SPEICHER_SCHNAPPSCHUSS_AUTO): boolean {
  if (wert === undefined || wert.trim() === '') return true
  const klein = wert.trim().toLowerCase()
  if (klein === 'true') return true
  if (klein === 'false') return false
  throw new Error(`SPEICHER_SCHNAPPSCHUSS_AUTO muss "true" oder "false" sein (hier: "${wert}")`)
}

export async function schnappschussBeiBedarf(jetzt: Date = new Date()): Promise<AutomatikStatus> {
  if (jetzt.getTime() < naechstePruefung) return 'gedrosselt'
  // Vor der Arbeit setzen: der Takt des Workers ist kuerzer als eine Messung.
  naechstePruefung = jetzt.getTime() + PRUEF_ABSTAND_MS
  const monat = aktuellerMonat(jetzt)
  try {
    if (!automatikAn()) return 'abgeschaltet'
    if (await leseSchnappschussKopf(monat)) return 'vorhanden'
    const ergebnis = await nimmSchnappschuss({ ausloeser: 'automatisch', ersetzen: false, jetzt })
    if (ergebnis.status === 'vorhanden') return 'vorhanden'
    FileLogger.info('speicher-schnappschuss', 'Monatlicher Schnappschuss genommen', {
      monat, libraries: ergebnis.kopf.libraries, sammlungen: ergebnis.kopf.sammlungen, nichtGelesen: ergebnis.kopf.fehler.length,
    })
    return 'genommen'
  } catch (error) {
    FileLogger.error('speicher-schnappschuss', 'Monatlicher Schnappschuss gescheitert', { monat, error: error instanceof Error ? error.message : String(error) })
    return 'fehler'
  }
}
