/**
 * @fileoverview Admin-Sicht „Kosten" (Wellen K7 und K6): liest je Library, was
 * die Erschliessung gekostet hat (gemessen seit Beginn der Messung, dazu die
 * Hochrechnung des Altbestands aus Welle K5), was die Fragen eines Monats
 * gekostet haben und welchen Anteil an den Monatskosten (Belege, verteilt nach
 * belegtem Platz) sie traegt. Nur hinter `pruefeKsAdmin()` aufrufen.
 *
 * @module admin
 */

import { gegenprobe } from '@/lib/belege/gegenprobe'
import { listVerbrauchZeilen } from '@/lib/db/queries-verbrauch'
import { FileLogger } from '@/lib/debug/logger'
import { leseErschliessungVerbrauchFuerAuswertung } from '@/lib/repositories/erschliessung-verbrauch-repo'
import { anteilFuer, type Verteilung } from '@/lib/speicher/datenhaltung-verteilen'
import { befragenAus, erstellenAus, inEur, kostenSumme } from '@/lib/verbrauch/admin-kosten'
import { erschliessungAuswerten, type ErschliessungEintrag } from '@/lib/verbrauch/erschliessung-auswerten'
import type { VerbrauchKostenStatus } from '@/lib/verbrauch/erschliessung-typen'
import { monatsGrenzen, usdEurKurs, verbrauchAuswerten } from '@/lib/verbrauch/rechnen'
import type { DatenhaltungAnteil, NichtMehrVorhanden } from '@/types/admin-datenhaltung'
import type { KostenLibrary, KostenUebersicht, KostenZeile } from '@/types/admin-kosten'
import { findeLibraryKurz, listeAlleLibraries, type LibraryKurz } from './alle-libraries'
import { begrenztParallel } from './begrenzt-parallel'
import { datenhaltungLibrary, ladeDatenhaltungMonat } from './datenhaltung-laden'

export { begrenztParallel }

/** So viele Libraries werden gleichzeitig gelesen. */
export const KOSTEN_PARALLEL = 4

interface Grenzen {
  von: Date
  bis: Date
}

/** Was im Monat GEMESSEN wurde (ohne Hochrechnung) — die eine Seite der Gegenprobe. */
export function erstellenImMonat(eintraege: ReadonlyArray<ErschliessungEintrag>, grenzen: Grenzen): { kostenUsd: number | null; kostenStatus: VerbrauchKostenStatus | null } {
  const imMonat = eintraege.filter((e) => {
    if (e.herkunft === 'hochgerechnet') return false
    const zeit = new Date(e.zeit).getTime()
    return zeit >= grenzen.von.getTime() && zeit < grenzen.bis.getTime()
  })
  const { kostenUsd, kostenStatus } = erschliessungAuswerten(imMonat).gesamt
  return { kostenUsd, kostenStatus }
}

interface Gelesen {
  zeile: KostenZeile
  /** null nur, wenn die Library nicht gelesen wurde. */
  monat: { kostenUsd: number | null; kostenStatus: VerbrauchKostenStatus | null } | null
}

async function zeileFuer(library: LibraryKurz, grenzen: Grenzen, kurs: number | null, datenhaltung: DatenhaltungAnteil): Promise<Gelesen> {
  try {
    const [erschliessung, fragen] = await Promise.all([
      leseErschliessungVerbrauchFuerAuswertung(library.libraryId),
      listVerbrauchZeilen({ libraryId: library.libraryId, von: grenzen.von, bis: grenzen.bis }),
    ])
    const summen = verbrauchAuswerten(fragen.zeilen, { kurs, betrachter: {}, nurEigen: false, limit: 0 }).summen
    return {
      zeile: {
        ...library,
        erstellen: erstellenAus(erschliessungAuswerten(erschliessung.eintraege), erschliessung.abgeschnitten, kurs),
        befragen: befragenAus(summen, fragen.abgeschnitten),
        datenhaltung,
      },
      monat: erstellenImMonat(erschliessung.eintraege, grenzen),
    }
  } catch (error) {
    // Die Zeile bleibt stehen und nennt den Fehler — eine Library faellt nie still aus der Liste.
    const fehler = error instanceof Error ? error.message : String(error)
    FileLogger.error('admin-kosten', 'Library nicht gelesen', { libraryId: library.libraryId, error: fehler })
    return { zeile: { ...library, erstellen: null, befragen: null, datenhaltung, fehler }, monat: null }
  }
}

/**
 * Anteile von Libraries, die im Schnappschuss stehen, aber nicht mehr auf der
 * Plattform sind. Ohne diese Zeile ergaeben die Zeilen der Tabelle nicht die
 * Summe: Ihr Anteil ist verteilt, gehoert aber zu keiner sichtbaren Library.
 */
export function nichtMehrVorhanden(verteilung: Verteilung, vorhanden: ReadonlySet<string>): NichtMehrVorhanden | null {
  const fehlende = [...verteilung.anteile].filter(([id]) => !vorhanden.has(id)).map(([, a]) => a)
  if (fehlende.length === 0) return null
  const betraege = fehlende.flatMap((a) => (a.zustand === 'verteilt' && a.betragEur !== null ? [a.betragEur] : []))
  return {
    libraries: fehlende.length,
    betragEur: betraege.length === 0 ? null : Math.round(betraege.reduce((s, x) => s + x, 0) * 100) / 100,
    belegtBytes: fehlende.reduce((s, a) => s + (a.belegtBytes ?? 0), 0),
  }
}

const MIT_LUECKE: ReadonlySet<VerbrauchKostenStatus> = new Set(['untergrenze', 'unbekannt'])

/** Alle Libraries der Plattform: Erstellen (gesamt), Befragen und Datenhaltung (Monat `JJJJ-MM`). */
export async function ladeKostenUebersicht(monat: string): Promise<KostenUebersicht> {
  const grenzen = monatsGrenzen(monat)
  const kurs = usdEurKurs()
  const [libraries, haltung] = await Promise.all([listeAlleLibraries(), ladeDatenhaltungMonat(monat)])
  const gelesen = await begrenztParallel(libraries, KOSTEN_PARALLEL, (library) => zeileFuer(library, grenzen, kurs, anteilFuer(haltung.verteilung, library.libraryId)))
  const zeilen = gelesen.map((g) => g.zeile)
  const summe = kostenSumme(zeilen, kurs)

  const mitPreis = gelesen.flatMap((g) => (g.monat && g.monat.kostenUsd !== null ? [g.monat.kostenUsd] : []))
  const luecke = summe.befragen.unvollstaendig || summe.befragen.ohnePreis > 0
    || gelesen.some((g) => g.monat === null || (g.monat.kostenStatus !== null && MIT_LUECKE.has(g.monat.kostenStatus)) || g.zeile.erstellen?.abgeschnitten === true)
  const g = haltung.schnappschuss?.gemeinsam ?? null
  return {
    monat,
    kostenVerfuegbar: kurs !== null,
    libraries: zeilen,
    summe,
    datenhaltung: haltung.monat,
    gemeinsam: g ? { belegtBytes: g.belegtBytes, gemeinsamBytes: g.gemeinsamBytes, verwaistBytes: g.verwaistBytes } : null,
    nichtMehrVorhanden: nichtMehrVorhanden(haltung.verteilung, new Set(libraries.map((l) => l.libraryId))),
    gegenprobe: gegenprobe({
      monat, belegeEur: haltung.summen.sprachmodelleEur, belege: haltung.summen.sprachmodelleBelege,
      befragenEur: summe.befragen.kostenEur, erstellenUsd: mitPreis.length === 0 ? null : mitPreis.reduce((s, x) => s + x, 0), kurs, luecke,
    }),
  }
}

/** Eine Library mit ihren Schritten und ihrer Datenhaltung im Monat; null, wenn es die Kennung nicht gibt. */
export async function ladeKostenLibrary(libraryId: string, monat: string): Promise<KostenLibrary | null> {
  // Erst pruefen, dass es die Library gibt: die Kennung wird Teil eines Sammlungsnamens.
  const library = await findeLibraryKurz(libraryId)
  if (!library) return null
  const kurs = usdEurKurs()
  const [{ eintraege, abgeschnitten }, haltung] = await Promise.all([leseErschliessungVerbrauchFuerAuswertung(library.libraryId), ladeDatenhaltungMonat(monat)])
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
    datenhaltung: datenhaltungLibrary(haltung, library.libraryId),
  }
}
