/**
 * @fileoverview Monatlicher Speicher-Schnappschuss ohne eigenen Zeitplaner
 * (Welle K6): Der Jobs-Worker ruft `schnappschussBeiBedarf()` in seinem Takt.
 *
 * Geprueft wird hoechstens einmal je Stunde und Prozess. Hat der laufende
 * Monat keinen ganzen Schnappschuss — keinen, oder nur einen Kopf ohne Zeilen
 * —, wird einer genommen; der erste Takt eines neuen Monats nimmt ihn also.
 * Laufen mehrere Prozesse, gilt am Ende ein Lauf (der juengste).
 *
 * Unvollstaendig (Sammlungen nicht lesbar): Die naechste stuendliche Pruefung
 * versucht es erneut, hoechstens `MAX_VERSUCHE` Mal je Monat. Danach bleibt
 * der letzte Schnappschuss stehen, das Protokoll sagt es deutlich, und die
 * Seite „Kosten" zeigt dem Admin die nicht gelesenen Sammlungen mit dem Knopf
 * zum Neu-Nehmen. Verteilt wird aus einem unvollstaendigen Schnappschuss nie.
 *
 * Abschalten: `SPEICHER_SCHNAPPSCHUSS_AUTO=false`. Dann gibt es nur den Knopf
 * des Admins. Die Funktion wirft nie; ein Fehler steht im Protokoll und der
 * Monat bleibt ohne Schnappschuss, bis die naechste Pruefung gelingt.
 */

import { FileLogger } from '@/lib/debug/logger'
import { leseSchnappschussKopf } from '@/lib/repositories/speicher-schnappschuss-repo'
import { aktuellerMonat } from '@/lib/verbrauch/rechnen'
import { nimmSchnappschuss } from './schnappschuss-nehmen'
import { istUnvollstaendig } from './schnappschuss-typen'

export const PRUEF_ABSTAND_MS = 60 * 60 * 1000
/** So oft je Monat misst der automatische Lauf, solange das Ergebnis unvollstaendig bleibt. */
export const MAX_VERSUCHE = 3

/**
 * `unvollstaendig` = gemessen, aber Sammlungen fehlen (naechste Pruefung versucht es wieder);
 * `aufgegeben` = die Obergrenze der Versuche ist erreicht, der letzte bleibt stehen.
 */
export type AutomatikStatus = 'abgeschaltet' | 'gedrosselt' | 'vorhanden' | 'genommen' | 'unvollstaendig' | 'aufgegeben' | 'fehler'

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
    // Ein Kopf ohne Zeilen kommt hier als null an — er wird repariert wie ein fehlender Schnappschuss.
    const vorhanden = await leseSchnappschussKopf(monat)
    if (vorhanden && !istUnvollstaendig(vorhanden)) return 'vorhanden'
    const bisher = vorhanden ? Math.max(1, vorhanden.versuche ?? 1) : 0
    if (bisher >= MAX_VERSUCHE) return 'aufgegeben'

    const versuche = bisher + 1
    const { status, kopf } = await nimmSchnappschuss({ ausloeser: 'automatisch', jetzt, versuche })
    if (status === 'vorhanden') return 'vorhanden'
    const zahlen = { monat, versuch: versuche, von: MAX_VERSUCHE, libraries: kopf.libraries, sammlungen: kopf.sammlungen, nichtGelesen: kopf.fehler.map((f) => f.name) }
    if (!istUnvollstaendig(kopf)) {
      FileLogger.info('speicher-schnappschuss', 'Monatlicher Schnappschuss genommen', zahlen)
      return 'genommen'
    }
    if (versuche >= MAX_VERSUCHE) {
      FileLogger.error('speicher-schnappschuss', 'Schnappschuss bleibt UNVOLLSTAENDIG — der automatische Lauf versucht es in diesem Monat nicht mehr. Der Monat wird nicht verteilt, bis ein Admin unter „Kosten" neu misst.', zahlen)
      return 'aufgegeben'
    }
    FileLogger.warn('speicher-schnappschuss', 'Schnappschuss unvollstaendig — naechster Versuch bei der naechsten Pruefung', zahlen)
    return 'unvollstaendig'
  } catch (error) {
    FileLogger.error('speicher-schnappschuss', 'Monatlicher Schnappschuss gescheitert', { monat, error: error instanceof Error ? error.message : String(error) })
    return 'fehler'
  }
}
