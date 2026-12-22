/**
 * @fileoverview Preis der Mistral-OCR an gespeicherten Messwerten korrigieren
 * (Owner 22.12.2026).
 *
 * Der Secretary rechnete bis Dezember 2026 mit 1 USD je 1.000 Seiten; Mistral
 * berechnet 4 USD (Rechnung: 0,0034 EUR je Seite, Kurs 0,85). Umgerechnet wird
 * nur, was genau dem alten Preis entspricht: Ein zweiter Lauf aendert nichts,
 * und was zu keinem der beiden Preise passt, bleibt stehen und wird genannt.
 *
 * Laeufe vor Welle K3 tragen keine Seitenzahl (Menge 0, Einheit Tokens). Sie
 * folgt aus dem alten Betrag und wird mitgespeichert — auch daran erkennt der
 * zweite Lauf, dass der Eintrag schon umgerechnet ist.
 */

import { leseHochrechnungen } from '@/lib/repositories/erschliessung-hochrechnung-repo'
import { VERBRAUCH_AUSWERTUNG_MAX, erschliessungVerbrauchSpeicher } from '@/lib/repositories/erschliessung-verbrauch-repo'
import type { VerbrauchAufruf, VerbrauchZeile } from './erschliessung-typen'

export const OCR_PREIS_ALT_USD = 0.001
export const OCR_PREIS_USD = 0.004
const OCR_ZWECK = 'mistral_ocr'
const TOLERANZ = 1e-6

const runde = (usd: number) => Math.round(usd * 1e6) / 1e6
const gleich = (a: number, b: number) => Math.abs(a - b) <= TOLERANZ

type ZeilenBefund = 'keine_ocr' | 'ohne_preis' | 'schon_richtig' | 'abweichend' | { zeile: VerbrauchZeile; seiten: number }

/** Zeile aus der Zeit vor Welle K3: der ganze Lauf als eine Zeile, Zweck = Prozessor, ohne Menge. */
const istPlatzhalter = (z: VerbrauchZeile) =>
  z.zweck === 'pdf' && z.einheit === 'tokens' && z.menge === 0 && z.modell.includes('mistral-ocr')

function pruefeZeile(z: VerbrauchZeile): ZeilenBefund {
  const platzhalter = istPlatzhalter(z)
  if (z.zweck !== OCR_ZWECK && !platzhalter) return 'keine_ocr'
  if (z.kostenUsd === null) return 'ohne_preis'
  // Zwei Modelle in einer Platzhalter-Zeile: Der Betrag ist nicht nur OCR.
  if (platzhalter && z.modell.includes(',')) return 'abweichend'
  const seiten = platzhalter ? Math.round(z.kostenUsd / OCR_PREIS_ALT_USD) : z.menge
  if ((!platzhalter && z.einheit !== 'seiten') || seiten <= 0) return 'abweichend'
  if (!platzhalter && gleich(z.kostenUsd, seiten * OCR_PREIS_USD)) return 'schon_richtig'
  if (!gleich(z.kostenUsd, seiten * OCR_PREIS_ALT_USD)) return 'abweichend'
  return { seiten, zeile: { ...z, zweck: OCR_ZWECK, einheit: 'seiten', menge: seiten, kostenUsd: runde(seiten * OCR_PREIS_USD) } }
}

export type AufrufBefund =
  | { art: 'keine_ocr' | 'ohne_preis' | 'schon_richtig' | 'abweichend' }
  | { art: 'korrigiert'; aufruf: VerbrauchAufruf; seiten: number; vorherUsd: number; nachherUsd: number }

/** Rechnet die OCR-Zeilen eines Aufrufs um; ein Aufruf mit abweichender Zeile bleibt ganz, wie er ist. */
export function korrigiereAufruf(aufruf: VerbrauchAufruf): AufrufBefund {
  const befunde = aufruf.zeilen.map(pruefeZeile)
  if (befunde.includes('abweichend')) return { art: 'abweichend' }
  let seiten = 0
  let vorher = 0
  let nachher = 0
  const zeilen = aufruf.zeilen.map((z, i) => {
    const b = befunde[i]
    if (typeof b === 'string') return z
    seiten += b.seiten
    vorher += z.kostenUsd ?? 0
    nachher += b.zeile.kostenUsd ?? 0
    return b.zeile
  })
  if (seiten > 0) {
    // Zeile mit Preis, Aufruf ohne: Der Eintrag stimmt selbst nicht.
    if (aufruf.kostenUsd === null) return { art: 'abweichend' }
    return {
      art: 'korrigiert', seiten, vorherUsd: vorher, nachherUsd: nachher,
      aufruf: { ...aufruf, zeilen, kostenUsd: runde(aufruf.kostenUsd + nachher - vorher) },
    }
  }
  if (befunde.includes('ohne_preis')) return { art: 'ohne_preis' }
  return { art: befunde.includes('schon_richtig') ? 'schon_richtig' : 'keine_ocr' }
}

export interface OcrPreisErgebnis {
  /** OCR-Aufrufe mit altem Preis; in der Vorschau: so viele WUERDEN umgerechnet. */
  korrigiert: number
  seiten: number
  /** Summe der betroffenen OCR-Betraege vor und nach der Umrechnung. */
  vorherUsd: number
  nachherUsd: number
  schonRichtig: number
  /** OCR-Aufrufe ohne Preis (gescheitert): bleiben ohne Preis. */
  ohnePreis: number
  abweichend: Array<{ jobId: string; prozessId: string; kostenUsd: number | null }>
  /** Eintraege, die waehrend des Laufs geaendert wurden: nicht korrigiert. */
  inzwischenGeaendert: number
  hochrechnungVorhanden: boolean
  abgeschnitten: boolean
}

export async function korrigiereOcrPreise(a: { libraryId: string; vorschau: boolean; jetzt: string }): Promise<OcrPreisErgebnis> {
  const speicher = await erschliessungVerbrauchSpeicher(a.libraryId)
  const docs = await speicher.lese(a.libraryId, {}, VERBRAUCH_AUSWERTUNG_MAX + 1)
  const e: OcrPreisErgebnis = {
    korrigiert: 0, seiten: 0, vorherUsd: 0, nachherUsd: 0, schonRichtig: 0, ohnePreis: 0, abweichend: [],
    inzwischenGeaendert: 0, hochrechnungVorhanden: (await leseHochrechnungen(a.libraryId)).length > 0,
    abgeschnitten: docs.length > VERBRAUCH_AUSWERTUNG_MAX,
  }
  for (const doc of docs.slice(0, VERBRAUCH_AUSWERTUNG_MAX)) {
    if (doc.herkunft !== 'gemessen') continue
    const befunde = doc.aufrufe.map(korrigiereAufruf)
    befunde.forEach((b, i) => {
      if (b.art === 'schon_richtig') e.schonRichtig += 1
      if (b.art === 'ohne_preis') e.ohnePreis += 1
      if (b.art === 'abweichend') e.abweichend.push({ jobId: doc.jobId, prozessId: doc.aufrufe[i].prozessId, kostenUsd: doc.aufrufe[i].kostenUsd })
    })
    const neu = befunde.filter((b) => b.art === 'korrigiert')
    if (neu.length === 0) continue
    if (!a.vorschau) {
      const aufrufe = doc.aufrufe.map((alt, i) => { const b = befunde[i]; return b.art === 'korrigiert' ? b.aufruf : alt })
      const geschrieben = await speicher.ersetzeAufrufe(
        { libraryId: a.libraryId, jobId: doc.jobId, schritt: doc.schritt }, aufrufe, doc.updatedAt, a.jetzt,
      )
      if (!geschrieben) { e.inzwischenGeaendert += 1; continue }
    }
    e.korrigiert += neu.length
    for (const b of neu) { e.seiten += b.seiten; e.vorherUsd += b.vorherUsd; e.nachherUsd += b.nachherUsd }
  }
  e.vorherUsd = runde(e.vorherUsd)
  e.nachherUsd = runde(e.nachherUsd)
  return e
}
