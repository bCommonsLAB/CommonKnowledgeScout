/**
 * @fileoverview Admin-Sicht „Kosten" (Welle K7): Zeile je Library und Summe
 * ueber alle Libraries. Rein, ohne Datenbank.
 *
 * Hier wird nichts geschaetzt: Ein fehlender Preis macht die Summe zur
 * Untergrenze, eine Library ohne Eintraege zaehlt nicht als 0. Die
 * Hochrechnung des Altbestands (K5) wird als eigener Betrag durchgereicht.
 */

import type { KostenBefragen, KostenErstellen, KostenSumme, KostenZeile } from '@/types/admin-kosten'
import { rundeWh } from './energie'
import { gemessenerAnteil, type ErschliessungAuswertung } from './erschliessung-auswerten'
import type { VerbrauchKostenStatus } from './erschliessung-typen'
import type { VerbrauchSummen } from './rechnen'

/** US-Dollar → Euro; null ohne Betrag oder ohne Kurs (nie ein geratener Kurs). */
export function inEur(kostenUsd: number | null, kurs: number | null): number | null {
  return kostenUsd === null || kurs === null ? null : kostenUsd * kurs
}

export function erstellenAus(a: ErschliessungAuswertung, abgeschnitten: boolean, kurs: number | null): KostenErstellen {
  return {
    kostenUsd: a.gesamt.kostenUsd,
    kostenEur: inEur(a.gesamt.kostenUsd, kurs),
    kostenStatus: a.gesamt.kostenStatus,
    jobs: a.gesamt.jobs,
    ohneAngabe: a.gesamt.ohneAngabe,
    abgeschnitten,
    von: a.von,
    hochgerechnetUsd: a.gesamt.hochgerechnetUsd,
    hochgerechnetEur: inEur(a.gesamt.hochgerechnetUsd, kurs),
    gemessenAnteil: a.gesamt.gemessenAnteil,
    gemessenAnteilMindestens: a.gesamt.gemessenAnteilMindestens,
    hochrechnungVom: a.hochrechnungVom,
    energieWh: a.gesamt.energieWh,
    hochgerechnetEnergieWh: a.gesamt.hochgerechnetEnergieWh,
    hochgerechnetEnergieUnvollstaendig: a.gesamt.hochgerechnetEnergieUnvollstaendig,
  }
}

export function befragenAus(s: VerbrauchSummen, abgeschnitten: boolean): KostenBefragen {
  return { fragen: s.fragen, kostenEur: s.kostenEur, ohnePreis: s.ohnePreis, abgeschnitten }
}

const OHNE_BETRAG: ReadonlySet<VerbrauchKostenStatus> = new Set(['kostenlos', 'aus_speicher'])

/**
 * Status der Summe ueber Libraries. Libraries ohne Eintraege (Status null)
 * zaehlen nicht mit; `unvollstaendig` (abgeschnitten oder nicht gelesen) macht
 * einen Betrag zur Untergrenze.
 */
export function summenStatus(status: ReadonlyArray<VerbrauchKostenStatus | null>, unvollstaendig: boolean): VerbrauchKostenStatus | null {
  const erfasst = status.filter((s): s is VerbrauchKostenStatus => s !== null)
  if (erfasst.length === 0) return null
  const mitBetrag = erfasst.some((s) => s === 'bekannt' || s === 'untergrenze')
  if (!mitBetrag) {
    if (erfasst.every((s) => OHNE_BETRAG.has(s))) return unvollstaendig ? 'untergrenze' : 'kostenlos'
    return erfasst.every((s) => s === 'unbekannt') ? 'unbekannt' : 'untergrenze'
  }
  const luecke = unvollstaendig || erfasst.some((s) => s === 'untergrenze' || s === 'unbekannt')
  return luecke ? 'untergrenze' : 'bekannt'
}

/** Summe ueber alle Zeilen; Zeilen mit `fehler` fehlen im Betrag und machen ihn unvollstaendig. */
export function kostenSumme(zeilen: ReadonlyArray<KostenZeile>, kurs: number | null): KostenSumme {
  const fehler = zeilen.filter((z) => z.fehler !== undefined).length
  const erstellen = zeilen.flatMap((z) => (z.erstellen ? [z.erstellen] : []))
  const befragen = zeilen.flatMap((z) => (z.befragen ? [z.befragen] : []))

  const erstellenLuecke = fehler > 0 || erstellen.some((e) => e.abgeschnitten)
  const status = summenStatus(erstellen.map((e) => e.kostenStatus), erstellenLuecke)
  const usd = status === null || status === 'unbekannt'
    ? null
    : Math.round(erstellen.reduce((s, e) => s + (e.kostenUsd ?? 0), 0) * 1e6) / 1e6
  const zeiten = erstellen.flatMap((e) => (e.von ? [e.von] : [])).sort()
  // Hochgerechnetes steht neben dem gemessenen Betrag, nie darin.
  const mitHochrechnung = erstellen.filter((e) => e.hochgerechnetUsd !== null)
  const hochgerechnetUsd = mitHochrechnung.length === 0 ? null : Math.round(mitHochrechnung.reduce((s, e) => s + (e.hochgerechnetUsd ?? 0), 0) * 1e6) / 1e6
  // Energie wie die Betraege: Gemessenes und Hochgerechnetes getrennt; unbekannte Teile fehlen und sind benannt.
  const mitEnergie = erstellen.flatMap((e) => (e.hochgerechnetEnergieWh === null ? [] : [e.hochgerechnetEnergieWh]))

  return {
    erstellen: {
      energieWh: rundeWh(erstellen.reduce((s, e) => s + e.energieWh, 0)),
      hochgerechnetEnergieWh: mitEnergie.length === 0 ? null : rundeWh(mitEnergie.reduce((s, w) => s + w, 0)),
      hochgerechnetEnergieUnvollstaendig: erstellen.some((e) => e.hochgerechnetEnergieUnvollstaendig),
      kostenUsd: usd,
      kostenEur: inEur(usd, kurs),
      kostenStatus: status,
      jobs: erstellen.reduce((s, e) => s + e.jobs, 0),
      ohneAngabe: erstellen.reduce((s, e) => s + e.ohneAngabe, 0),
      unvollstaendig: erstellenLuecke,
      von: zeiten[0] ?? null,
      hochgerechnetUsd,
      hochgerechnetEur: inEur(hochgerechnetUsd, kurs),
      ...gemessenerAnteil({ kostenUsd: usd, kostenStatus: status }, hochgerechnetUsd),
      hochgerechnetLibraries: mitHochrechnung.length,
    },
    befragen: {
      fragen: befragen.reduce((s, b) => s + b.fragen, 0),
      kostenEur: kurs === null ? null : befragen.reduce((s, b) => s + (b.kostenEur ?? 0), 0),
      ohnePreis: befragen.reduce((s, b) => s + b.ohnePreis, 0),
      unvollstaendig: fehler > 0 || befragen.some((b) => b.abgeschnitten),
    },
    fehler,
  }
}
