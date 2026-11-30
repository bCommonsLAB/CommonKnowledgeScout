/**
 * @fileoverview Preise je Einheit aus gemessenen Laeufen (Welle K5).
 *
 * Rein, ohne Datenbank. Die Stichprobe ist plattformweit — der Aufrufer gibt
 * die gemessenen Eintraege aller Libraries herein. Ohne Stichprobe gibt es
 * KEINEN Preis: nie ein Vorgabewert, nie ein Listenpreis aus dem Plan.
 *
 * Zwei Preise:
 * - je Einheit (Tokens, Seiten, Sekunden): Summe der Kosten durch Summe der
 *   Menge ueber Zeilen mit Preis, nicht gescheitert, nicht aus dem Speicher;
 * - je Dokument: Summe der Kosten eines Schritts durch die Zahl der Jobs, deren
 *   Kosten in diesem Schritt vollstaendig bekannt sind. Fuer die Extraktion
 *   getrennt nach Art der Quelle, weil OCR und Transkription sonst gemischt
 *   wuerden.
 */

import { summiereAufrufe, type VerbrauchAufruf, type VerbrauchSchritt, type VerbrauchZeile } from './erschliessung-typen'
import { rundeUsd, type PreisStichprobe, type QuellArt } from './hochrechnung-typen'

/** Ein gemessener Eintrag (je Job und Schritt) als Grundlage der Preise. */
export interface GemessenerEintrag {
  libraryId: string
  jobId: string
  schritt: VerbrauchSchritt
  aufrufe: VerbrauchAufruf[]
}

export type PreisEinheit = VerbrauchZeile['einheit'] | 'dokumente'

export interface EinheitsPreis {
  schritt: VerbrauchSchritt
  /** Nur bei einem Preis je Dokument der Extraktion gesetzt; sonst `null`. */
  art: QuellArt | null
  einheit: PreisEinheit
  /** US-Dollar je Einheit, ungerundet. */
  preisUsd: number
  stichprobe: PreisStichprobe
}

/** Zwecke, die der Nachtrag aelterer Messwerte aus dem Prozessor bildet, und die des Secretary seit K3. */
const ART_JE_ZWECK: Readonly<Record<string, QuellArt>> = {
  pdf: 'pdf', mistral_ocr: 'pdf', ocr: 'pdf',
  audio: 'aufnahme', video: 'aufnahme', transcription: 'aufnahme',
  office: 'office',
}

/**
 * Art der Quelle eines gemessenen Extraktions-Eintrags aus Einheit und Zweck
 * seiner Zeilen. `null`, wenn die Zeilen keine oder mehrere Arten nennen —
 * solche Jobs gehen in keinen Preis je Dokument ein.
 */
export function artAusZeilen(aufrufe: ReadonlyArray<VerbrauchAufruf>): QuellArt | null {
  const arten = new Set<QuellArt>()
  for (const zeile of aufrufe.flatMap((a) => a.zeilen)) {
    if (zeile.einheit === 'seiten') arten.add('pdf')
    else if (zeile.einheit === 'sekunden') arten.add('aufnahme')
    else {
      const art = ART_JE_ZWECK[zeile.zweck]
      if (art !== undefined) arten.add(art)
    }
  }
  return arten.size === 1 ? [...arten][0] : null
}

function zaehlbar(aufruf: VerbrauchAufruf, zeile: VerbrauchZeile): boolean {
  if (aufruf.ausSpeicher === true || aufruf.kostenStatus === 'aus_speicher') return false
  return zeile.kostenUsd !== null && !zeile.gescheitert && zeile.menge > 0
}

interface Sammler { kosten: number; menge: number; zeilen: number; jobs: Set<string>; libraries: Set<string> }
const neuerSammler = (): Sammler => ({ kosten: 0, menge: 0, zeilen: 0, jobs: new Set(), libraries: new Set() })

function sammle(karte: Map<string, Sammler>, schluessel: string): Sammler {
  const vorhanden = karte.get(schluessel)
  if (vorhanden) return vorhanden
  const neu = neuerSammler()
  karte.set(schluessel, neu)
  return neu
}

/** Bildet alle Preise, die die Stichprobe hergibt. Leere Stichprobe → leere Liste. */
export function einheitspreise(eintraege: ReadonlyArray<GemessenerEintrag>): EinheitsPreis[] {
  const jeEinheit = new Map<string, Sammler>()
  const jeDokument = new Map<string, Sammler>()
  for (const e of eintraege) {
    const job = `${e.libraryId}\u0000${e.jobId}`
    for (const aufruf of e.aufrufe) {
      for (const zeile of aufruf.zeilen) {
        if (!zaehlbar(aufruf, zeile)) continue
        const s = sammle(jeEinheit, `${e.schritt}|${zeile.einheit}`)
        s.kosten += zeile.kostenUsd ?? 0
        s.menge += zeile.menge
        s.zeilen += 1
        s.jobs.add(job)
        s.libraries.add(e.libraryId)
      }
    }
    // Je Dokument: nur Jobs, deren Kosten in diesem Schritt vollstaendig bekannt sind.
    const summe = summiereAufrufe(e.aufrufe)
    if (summe.kostenStatus !== 'bekannt' || summe.kostenUsd === null) continue
    const art = e.schritt === 'extraktion' ? artAusZeilen(e.aufrufe) : null
    if (e.schritt === 'extraktion' && art === null) continue
    const s = sammle(jeDokument, `${e.schritt}|${art ?? ''}`)
    s.kosten += summe.kostenUsd
    s.menge += 1
    s.jobs.add(job)
    s.libraries.add(e.libraryId)
  }

  const preise: EinheitsPreis[] = []
  for (const [schluessel, s] of jeEinheit) {
    const [schritt, einheit] = schluessel.split('|') as [VerbrauchSchritt, VerbrauchZeile['einheit']]
    if (s.menge <= 0) continue
    preise.push({ schritt, art: null, einheit, preisUsd: s.kosten / s.menge, stichprobe: { zeilen: s.zeilen, jobs: s.jobs.size, menge: s.menge, libraries: s.libraries.size } })
  }
  for (const [schluessel, s] of jeDokument) {
    const [schritt, art] = schluessel.split('|') as [VerbrauchSchritt, QuellArt | '']
    if (s.jobs.size === 0) continue
    preise.push({
      schritt, art: art === '' ? null : art, einheit: 'dokumente', preisUsd: s.kosten / s.jobs.size,
      stichprobe: { zeilen: 0, jobs: s.jobs.size, menge: s.jobs.size, libraries: s.libraries.size },
    })
  }
  return preise
}

/** Der Preis fuer Schritt, Art und Einheit; `null`, wenn die Stichprobe keinen hergibt. */
export function findePreis(preise: ReadonlyArray<EinheitsPreis>, schritt: VerbrauchSchritt, art: QuellArt | null, einheit: PreisEinheit): EinheitsPreis | null {
  return preise.find((p) => p.schritt === schritt && p.art === art && p.einheit === einheit) ?? null
}

/** Preis fuer die Antwort eines Werkzeugs: gerundet, mit Stichprobe. */
export function preisAngabe(p: EinheitsPreis): { schritt: VerbrauchSchritt; art: QuellArt | null; einheit: PreisEinheit; preisJeEinheitUsd: number; stichprobe: PreisStichprobe } {
  return { schritt: p.schritt, art: p.art, einheit: p.einheit, preisJeEinheitUsd: Math.round(p.preisUsd * 1e9) / 1e9, stichprobe: { ...p.stichprobe, menge: rundeUsd(p.stichprobe.menge) } }
}
