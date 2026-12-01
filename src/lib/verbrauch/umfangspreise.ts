/**
 * @fileoverview Preise je Zeichen fuer Transformation und Einbettung (Welle K5,
 * Nachtrag 2.102.0). Rein, ohne Datenbank.
 *
 * Ein Preis je Stueck liegt bei diesen beiden Schritten um ein Vielfaches
 * daneben: Ein langes Dokument kostet ein Mehrfaches eines kurzen. Der Preis je
 * Zeichen haengt an einer Groesse, die sich in MongoDB zaehlen laesst, ohne Text
 * zu uebertragen (`textumfang-zaehlen.ts`):
 *
 * - Transformation: Zeichen des Transkripts der Quelle. Abgerechnet werden
 *   Vorlage, Transkript und Antwort; das Transkript ist der Teil, der mit dem
 *   Dokument waechst. Je gelungenem Aufruf einmal — ein Aufruf sendet das
 *   Transkript einmal und erzeugt ein Artefakt.
 * - Einbettung: Zeichen der Chunks des Dokuments im Index. Das ist der Text,
 *   der eingebettet wurde (Metadaten-Vorspann, Dokument, Anhang aus den
 *   Transkripten verbundener Quellen), samt Ueberlappung der Chunks. Je Job
 *   einmal — ein Ingest-Job bettet ein Dokument ein.
 *
 * Preis = Summe der Kosten durch Summe der Zeichen. Es zaehlen nur Aufrufe mit
 * bekanntem Preis, nicht gescheitert, nicht aus dem Speicher. Ob ein Preis
 * benutzt wird, entscheidet `trenneNachStichprobe` an der Zahl der Jobs.
 */

import { zeilenEnergieWh } from './energie'
import { PreisSammler, gelungen, modellDesAufrufs, type EinheitsPreis } from './einheitspreise'
import { summiereAufrufe, type VerbrauchAufruf } from './erschliessung-typen'
import { STICHPROBE_MIN_JOBS, quellArtAusName, type RueckfallGrund } from './hochrechnung-typen'

export type UmfangSchritt = 'transformation' | 'einbettung'

/** Was die Zaehlung am Twin ueber eine Quelle sagt (`textumfang-zaehlen.ts`). */
export interface TranskriptLage {
  sourceName: string
  sammeldatei: boolean
  transkriptAlterAufbau: boolean
  transkriptZeichen: number | null
}

/**
 * Ob das Transkript am Twin die Bezugsgroesse einer Transformation sein kann —
 * fuer Stichprobe UND Bestand dieselbe Antwort. Nicht bei Text- und
 * Markdown-Quellen (die Datei selbst geht an das Modell, ein Transkript am Twin
 * waere ein anderer oder aelterer Text) und nicht bei Sammeldateien (hinaus geht
 * der zusammengesetzte Text ihrer Quellen, der nirgends gespeichert ist).
 */
export function transkriptAlsBezug(q: TranskriptLage): { zeichen: number } | { grund: RueckfallGrund } {
  if (q.sammeldatei || quellArtAusName(q.sourceName) === 'text') return { grund: 'eingang_nicht_transkript' }
  if (q.transkriptAlterAufbau) return { grund: 'transkript_alter_aufbau' }
  if (q.transkriptZeichen === null || !(q.transkriptZeichen > 0)) return { grund: 'umfang_unbekannt' }
  return { zeichen: q.transkriptZeichen }
}

/** Ein gemessener Eintrag mit bekannter Quelle und dem Textumfang, der fuer ihn zaehlbar war. */
export interface UmfangMessung {
  libraryId: string
  jobId: string
  schritt: UmfangSchritt
  aufrufe: VerbrauchAufruf[]
  /** Zeichen der Bezugsgroesse; `null`, wenn sie in der Library nicht zaehlbar ist. */
  zeichen: number | null
}

export interface Umfangspreise {
  preise: EinheitsPreis[]
  /** Eintraege je Schritt, deren Umfang nicht zaehlbar war: Sie fehlen im Preis je Zeichen. */
  ohneUmfang: Partial<Record<UmfangSchritt, number>>
}

/** Preise je Zeichen: je Schritt ueber alle Modelle, bei der Transformation zusaetzlich je Modell. */
export function umfangspreise(messungen: ReadonlyArray<UmfangMessung>): Umfangspreise {
  const sammler = new PreisSammler()
  const ohneUmfang: Partial<Record<UmfangSchritt, number>> = {}
  for (const m of messungen) {
    if (m.zeichen === null || !(m.zeichen > 0)) {
      ohneUmfang[m.schritt] = (ohneUmfang[m.schritt] ?? 0) + 1
      continue
    }
    const job = `${m.libraryId}\u0000${m.jobId}`
    if (m.schritt === 'transformation') {
      for (const aufruf of m.aufrufe) {
        if (!gelungen(aufruf) || aufruf.kostenUsd === null) continue
        const wert = { kosten: aufruf.kostenUsd, energieWh: zeilenEnergieWh(aufruf.zeilen), menge: m.zeichen, zeilen: aufruf.zeilen.length, job, libraryId: m.libraryId }
        sammler.zaehle({ schritt: m.schritt, art: null, einheit: 'zeichen', modell: null }, wert)
        const modell = modellDesAufrufs(aufruf)
        if (modell !== null) sammler.zaehle({ schritt: m.schritt, art: null, einheit: 'zeichen', modell }, wert)
      }
      continue
    }
    // Einbettung: der Job als Ganzes — nur, wenn seine Kosten vollstaendig bekannt sind und nichts gescheitert ist.
    const summe = summiereAufrufe(m.aufrufe)
    if (summe.kostenStatus !== 'bekannt' || summe.kostenUsd === null || !m.aufrufe.every(gelungen)) continue
    sammler.zaehle(
      { schritt: m.schritt, art: null, einheit: 'zeichen', modell: null },
      { kosten: summe.kostenUsd, energieWh: summe.energieWh, menge: m.zeichen, zeilen: m.aufrufe.reduce((n, a) => n + a.zeilen.length, 0), job, libraryId: m.libraryId },
    )
  }
  return { preise: sammler.preise(), ohneUmfang }
}

/**
 * Trennt Preise, deren Stichprobe zu klein ist, von den benutzbaren. Die
 * Schwelle gilt fuer Preise je Zeichen und fuer Preise eines einzelnen Modells;
 * die Preise je Seite, Sekunde und Stueck ueber alle Modelle bleiben wie bisher.
 */
export function trenneNachStichprobe(preise: ReadonlyArray<EinheitsPreis>): { benutzbar: EinheitsPreis[]; zuKlein: EinheitsPreis[] } {
  const benutzbar: EinheitsPreis[] = []
  const zuKlein: EinheitsPreis[] = []
  for (const p of preise) {
    const schwelleGilt = p.einheit === 'zeichen' || p.modell !== null
    if (schwelleGilt && p.stichprobe.jobs < STICHPROBE_MIN_JOBS) zuKlein.push(p)
    else benutzbar.push(p)
  }
  return { benutzbar, zuKlein }
}
