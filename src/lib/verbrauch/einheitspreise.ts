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
 * - je Dokument (Extraktion, Einbettung): Summe der Kosten eines Schritts durch
 *   die Zahl der Jobs, deren Kosten in diesem Schritt vollstaendig bekannt sind
 *   und die keinen gescheiterten Aufruf enthalten. Fuer die Extraktion getrennt
 *   nach Art der Quelle, weil OCR und Transkription sonst gemischt wuerden;
 * - je Artefakt (Transformation, Bildanalyse): Summe der Kosten durch die Zahl
 *   der gelungenen AUFRUFE. Der Bestand zaehlt dort Artefakte (Vorlage mal
 *   Sprache), und ein Aufruf erzeugt eines — ein Job kann mehrere enthalten.
 *
 * Der Nenner meint damit immer dasselbe wie die Stueckzahl, mit der der Preis
 * malgenommen wird (`STUECK_BEDEUTUNG`). Preise je Artefakt gibt es zusaetzlich
 * je Modell; Preise je Zeichen bildet `umfangspreise.ts`.
 */

import { mengeEnergieWh, zeilenEnergieWh } from './energie'
import { summiereAufrufe, type VerbrauchAufruf, type VerbrauchSchritt, type VerbrauchZeile } from './erschliessung-typen'
import { rundeUsd, type PreisStichprobe, type QuellArt } from './hochrechnung-typen'
import { modellDerZeilen } from './modell-regel'

/** Ein gemessener Eintrag (je Job und Schritt) als Grundlage der Preise. */
export interface GemessenerEintrag {
  libraryId: string
  jobId: string
  schritt: VerbrauchSchritt
  aufrufe: VerbrauchAufruf[]
}

export type PreisEinheit = VerbrauchZeile['einheit'] | 'zeichen' | 'dokumente' | 'artefakte'

/** Schritte, deren Stueckpreis je gelungenem Aufruf gebildet wird (ein Aufruf = ein Artefakt). */
export const SCHRITTE_JE_ARTEFAKT: ReadonlySet<VerbrauchSchritt> = new Set<VerbrauchSchritt>(['transformation', 'bildanalyse'])

export interface EinheitsPreis {
  schritt: VerbrauchSchritt
  /** Nur bei einem Preis je Dokument der Extraktion gesetzt; sonst `null`. */
  art: QuellArt | null
  einheit: PreisEinheit
  /** `null` = ueber alle Modelle; sonst nur aus Aufrufen dieses Modells (Preise je Artefakt und je Zeichen). */
  modell: string | null
  /** US-Dollar je Einheit, ungerundet. */
  preisUsd: number
  /** Energie je Einheit in Wh (obere Grenze): dieselben Zeilen und derselbe Nenner wie `preisUsd`. */
  energieWhJeEinheit: number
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

/** Ein Aufruf taugt als Stueck der Stichprobe: Preis bekannt, nicht aus dem Speicher, keine gescheiterte Zeile. */
export function gelungen(aufruf: VerbrauchAufruf): boolean {
  if (aufruf.ausSpeicher === true || aufruf.kostenStatus !== 'bekannt') return false
  return !aufruf.zeilen.some((z) => z.gescheitert)
}

/** Das Modell eines Aufrufs nach der gemeinsamen Regel (`modell-regel.ts`) — dieselbe wie beim Stempel `llm_model`. */
export function modellDesAufrufs(aufruf: VerbrauchAufruf): string | null {
  return modellDerZeilen(aufruf.zeilen)
}

/** Sammelt Kosten und Menge je Schluessel und bildet daraus Preise; auch von `umfangspreise.ts` benutzt. */
export class PreisSammler {
  private readonly karte = new Map<string, { kopf: Pick<EinheitsPreis, 'schritt' | 'art' | 'einheit' | 'modell'>; kosten: number; energieWh: number; menge: number; zeilen: number; jobs: Set<string>; libraries: Set<string> }>()

  zaehle(kopf: Pick<EinheitsPreis, 'schritt' | 'art' | 'einheit' | 'modell'>, wert: { kosten: number; energieWh: number; menge: number; zeilen: number; job: string; libraryId: string }): void {
    const schluessel = [kopf.schritt, kopf.art ?? '', kopf.einheit, kopf.modell ?? ''].join('\u0000')
    const s = this.karte.get(schluessel) ?? { kopf, kosten: 0, energieWh: 0, menge: 0, zeilen: 0, jobs: new Set<string>(), libraries: new Set<string>() }
    s.kosten += wert.kosten
    s.energieWh += wert.energieWh
    s.menge += wert.menge
    s.zeilen += wert.zeilen
    s.jobs.add(wert.job)
    s.libraries.add(wert.libraryId)
    this.karte.set(schluessel, s)
  }

  preise(): EinheitsPreis[] {
    return [...this.karte.values()].filter((s) => s.menge > 0).map((s) => ({
      ...s.kopf, preisUsd: s.kosten / s.menge, energieWhJeEinheit: s.energieWh / s.menge,
      stichprobe: { zeilen: s.zeilen, jobs: s.jobs.size, menge: s.menge, libraries: s.libraries.size },
    }))
  }
}

/** Bildet alle Preise, die die Stichprobe hergibt. Leere Stichprobe → leere Liste. */
export function einheitspreise(eintraege: ReadonlyArray<GemessenerEintrag>): EinheitsPreis[] {
  const jeEinheit = new PreisSammler()
  const jeStueck = new PreisSammler()
  for (const e of eintraege) {
    const job = `${e.libraryId}\u0000${e.jobId}`
    for (const aufruf of e.aufrufe) {
      for (const zeile of aufruf.zeilen) {
        if (!zaehlbar(aufruf, zeile)) continue
        jeEinheit.zaehle({ schritt: e.schritt, art: null, einheit: zeile.einheit, modell: null }, { kosten: zeile.kostenUsd ?? 0, energieWh: mengeEnergieWh(zeile.einheit, zeile.menge), menge: zeile.menge, zeilen: 1, job, libraryId: e.libraryId })
      }
    }
    if (SCHRITTE_JE_ARTEFAKT.has(e.schritt)) {
      // Je Artefakt: jeder gelungene Aufruf mit bekanntem Preis zaehlt einmal — ueber alle Modelle und, wo er genau eines nennt, fuer dieses.
      for (const aufruf of e.aufrufe) {
        if (!gelungen(aufruf) || aufruf.kostenUsd === null) continue
        const wert = { kosten: aufruf.kostenUsd, energieWh: zeilenEnergieWh(aufruf.zeilen), menge: 1, zeilen: aufruf.zeilen.length, job, libraryId: e.libraryId }
        jeStueck.zaehle({ schritt: e.schritt, art: null, einheit: 'artefakte', modell: null }, wert)
        const modell = modellDesAufrufs(aufruf)
        if (modell !== null) jeStueck.zaehle({ schritt: e.schritt, art: null, einheit: 'artefakte', modell }, wert)
      }
      continue
    }
    // Je Dokument: nur Jobs, deren Kosten in diesem Schritt vollstaendig bekannt sind und die nichts Gescheitertes enthalten.
    const summe = summiereAufrufe(e.aufrufe)
    if (summe.kostenStatus !== 'bekannt' || summe.kostenUsd === null || !e.aufrufe.every(gelungen)) continue
    const art = e.schritt === 'extraktion' ? artAusZeilen(e.aufrufe) : null
    if (e.schritt === 'extraktion' && art === null) continue
    jeStueck.zaehle({ schritt: e.schritt, art, einheit: 'dokumente', modell: null }, { kosten: summe.kostenUsd, energieWh: summe.energieWh, menge: 1, zeilen: e.aufrufe.reduce((n, a) => n + a.zeilen.length, 0), job, libraryId: e.libraryId })
  }
  return [...jeEinheit.preise(), ...jeStueck.preise()]
}

/** Der Preis fuer Schritt, Art, Einheit und Modell (`null` = ueber alle Modelle); `null`, wenn die Stichprobe keinen hergibt. */
export function findePreis(preise: ReadonlyArray<EinheitsPreis>, schritt: VerbrauchSchritt, art: QuellArt | null, einheit: PreisEinheit, modell: string | null = null): EinheitsPreis | null {
  return preise.find((p) => p.schritt === schritt && p.art === art && p.einheit === einheit && p.modell === modell) ?? null
}

export type PreisAngabe = Pick<EinheitsPreis, 'schritt' | 'art' | 'einheit' | 'modell'> & { preisJeEinheitUsd: number; energieWhJeEinheit: number; stichprobe: PreisStichprobe }

/** Preis fuer die Antwort eines Werkzeugs: gerundet, mit Stichprobe. */
export function preisAngabe(p: EinheitsPreis): PreisAngabe {
  // Zwoelf Stellen: ein Preis je Zeichen liegt um 1e-7 und verloere bei neun Stellen seine Genauigkeit.
  return { schritt: p.schritt, art: p.art, einheit: p.einheit, modell: p.modell, preisJeEinheitUsd: Math.round(p.preisUsd * 1e12) / 1e12, energieWhJeEinheit: Math.round(p.energieWhJeEinheit * 1e12) / 1e12, stichprobe: { ...p.stichprobe, menge: rundeUsd(p.stichprobe.menge) } }
}
