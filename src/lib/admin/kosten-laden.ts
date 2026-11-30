/**
 * @fileoverview Admin-Sicht „Kosten" (Welle K7): liest je Library, was die
 * Erschliessung gekostet hat (gemessen seit Beginn der Messung, dazu die
 * Hochrechnung des Altbestands aus Welle K5) und was die Fragen eines Monats
 * gekostet haben. Nur hinter `pruefeKsAdmin()` aufrufen.
 *
 * @module admin
 */

import { listVerbrauchZeilen } from '@/lib/db/queries-verbrauch'
import { FileLogger } from '@/lib/debug/logger'
import { leseErschliessungVerbrauchFuerAuswertung } from '@/lib/repositories/erschliessung-verbrauch-repo'
import { befragenAus, erstellenAus, inEur, kostenSumme } from '@/lib/verbrauch/admin-kosten'
import { erschliessungAuswerten } from '@/lib/verbrauch/erschliessung-auswerten'
import { monatsGrenzen, usdEurKurs, verbrauchAuswerten } from '@/lib/verbrauch/rechnen'
import type { KostenLibrary, KostenUebersicht, KostenZeile } from '@/types/admin-kosten'
import { findeLibraryKurz, listeAlleLibraries, type LibraryKurz } from './alle-libraries'

/** So viele Libraries werden gleichzeitig gelesen. */
export const KOSTEN_PARALLEL = 4

/** Fuehrt `arbeit` fuer alle Eintraege aus, hoechstens `grenze` zugleich; Reihenfolge bleibt. */
export async function begrenztParallel<T, R>(eintraege: ReadonlyArray<T>, grenze: number, arbeit: (eintrag: T) => Promise<R>): Promise<R[]> {
  if (!Number.isInteger(grenze) || grenze < 1) throw new Error(`begrenztParallel: grenze muss >= 1 sein (hier: ${grenze})`)
  const ergebnisse = new Array<R>(eintraege.length)
  let naechster = 0
  const laeufer = async (): Promise<void> => {
    while (naechster < eintraege.length) {
      const index = naechster
      naechster += 1
      ergebnisse[index] = await arbeit(eintraege[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(grenze, eintraege.length) }, laeufer))
  return ergebnisse
}

async function zeileFuer(library: LibraryKurz, grenzen: { von: Date; bis: Date }, kurs: number | null): Promise<KostenZeile> {
  try {
    const [erschliessung, fragen] = await Promise.all([
      leseErschliessungVerbrauchFuerAuswertung(library.libraryId),
      listVerbrauchZeilen({ libraryId: library.libraryId, von: grenzen.von, bis: grenzen.bis }),
    ])
    const summen = verbrauchAuswerten(fragen.zeilen, { kurs, betrachter: {}, nurEigen: false, limit: 0 }).summen
    return {
      ...library,
      erstellen: erstellenAus(erschliessungAuswerten(erschliessung.eintraege), erschliessung.abgeschnitten, kurs),
      befragen: befragenAus(summen, fragen.abgeschnitten),
      datenhaltung: null,
    }
  } catch (error) {
    // Die Zeile bleibt stehen und nennt den Fehler — eine Library faellt nie still aus der Liste.
    const fehler = error instanceof Error ? error.message : String(error)
    FileLogger.error('admin-kosten', 'Library nicht gelesen', { libraryId: library.libraryId, error: fehler })
    return { ...library, erstellen: null, befragen: null, datenhaltung: null, fehler }
  }
}

/** Alle Libraries der Plattform: Erstellen (gesamt) und Befragen (Monat `JJJJ-MM`). */
export async function ladeKostenUebersicht(monat: string): Promise<KostenUebersicht> {
  const grenzen = monatsGrenzen(monat)
  const kurs = usdEurKurs()
  const libraries = await listeAlleLibraries()
  const zeilen = await begrenztParallel(libraries, KOSTEN_PARALLEL, (library) => zeileFuer(library, grenzen, kurs))
  return { monat, kostenVerfuegbar: kurs !== null, libraries: zeilen, summe: kostenSumme(zeilen, kurs) }
}

/** Eine Library mit ihren Schritten; null, wenn es die Kennung auf der Plattform nicht gibt. */
export async function ladeKostenLibrary(libraryId: string): Promise<KostenLibrary | null> {
  // Erst pruefen, dass es die Library gibt: die Kennung wird Teil eines Sammlungsnamens.
  const library = await findeLibraryKurz(libraryId)
  if (!library) return null
  const kurs = usdEurKurs()
  const { eintraege, abgeschnitten } = await leseErschliessungVerbrauchFuerAuswertung(library.libraryId)
  const a = erschliessungAuswerten(eintraege)
  return {
    ...library,
    kostenVerfuegbar: kurs !== null,
    abgeschnitten,
    von: a.von,
    bis: a.bis,
    hochrechnungVom: a.hochrechnungVom,
    gesamt: { ...a.gesamt, kostenEur: inEur(a.gesamt.kostenUsd, kurs), hochgerechnetEur: inEur(a.gesamt.hochgerechnetUsd, kurs) },
    schritte: a.schritte.map((s) => ({ ...s, kostenEur: inEur(s.kostenUsd, kurs), hochgerechnetEur: inEur(s.hochgerechnetUsd, kurs) })),
  }
}
