/**
 * @fileoverview Dauer von Aufnahmen aus der Laenge des Transkripts (Welle K5,
 * Nachtrag 2.104.0, Owner 01.12.2026). Rein, ohne Datenbank.
 *
 * Die Dauer steht nur an wenigen Transkripten (`audio_duration`,
 * `video_duration`). Ohne sie gab es nur den Preis je Dokument — gebildet aus
 * kurzen Aufnahmen und fuer lange viel zu niedrig. Zaehlbar ist aber die Laenge
 * des Transkripts (`textumfang-zaehlen.ts`). Das Verhaeltnis dazu kommt aus der
 * plattformweiten Stichprobe:
 *
 *   Sekunden je Zeichen = Summe der gemessenen Sekunden / Summe der Zeichen
 *
 * ueber gemessene Extraktionen mit Zeilen der Einheit `sekunden`, bekannter
 * Quelle und zaehlbarem Transkript am Twin. Ein Job zaehlt nur ganz: Ist eine
 * seiner Sekunden-Zeilen gescheitert oder kam ein solcher Aufruf aus dem
 * Speicher, ist seine Dauer nicht vollstaendig gemessen, und er faellt heraus.
 *
 * Eine Quelle zaehlt EINMAL, auch wenn sie mehrfach gemessen ist: Am Twin steht
 * nur ein Transkript. Zaehlte jeder Lauf, stuenden dieselben Zeichen mehrfach im
 * Nenner und die Quelle haette mehrfaches Gewicht. Genommen wird der Lauf mit
 * den meisten Sekunden — das Transkript am Twin gehoert am ehesten zum
 * vollstaendigen Lauf, nicht zu einem kuerzeren Teil- oder Probelauf.
 *
 * Das Verhaeltnis ist das Sprechtempo der Stichprobe. Pausen und Musik stehen
 * nicht im Transkript: Die geschaetzte Dauer liegt dann unter der echten.
 */

import { findePreis, type EinheitsPreis } from './einheitspreise'
import type { VerbrauchAufruf } from './erschliessung-typen'
import { STICHPROBE_MIN_JOBS, type RueckfallGrund } from './hochrechnung-typen'

/** Eine gemessene Extraktion mit Sekunden-Zeilen und, soweit zaehlbar, den Zeichen des Transkripts ihrer Quelle. */
export interface DauerMessung {
  libraryId: string
  jobId: string
  /** `null` = der Eintrag traegt keine Quell-Kennung (nachgetragene aeltere Messwerte). */
  sourceItemId: string | null
  aufrufe: VerbrauchAufruf[]
  /** Zeichen des Transkripts am Twin; `null`, wenn es dort nicht zaehlbar ist. */
  zeichen: number | null
}

export interface DauerVerhaeltnis {
  /** Sekunden je Zeichen, ungerundet; `null`, wenn keine Messung taugt. */
  sekundenJeZeichen: number | null
  /** true = die Stichprobe erreicht `mindestJobs`; nur dann wird das Verhaeltnis benutzt. */
  benutzbar: boolean
  mindestJobs: number
  /** Woraus das Verhaeltnis gebildet ist — nur Zahlen. `jobs` zaehlt eine Quelle einmal. */
  stichprobe: { jobs: number; sekunden: number; zeichen: number; libraries: number }
  /** Gemessene Transkriptionen, die NICHT eingingen, je Grund. */
  nichtGezaehlt: { ohneQuelle: number; ohneUmfang: number; unvollstaendig: number; mehrfachGemessen: number }
}

/** Ob ein gemessener Eintrag eine Transkription ist: Er nennt Zeilen der Einheit `sekunden`. */
export function hatSekundenZeilen(aufrufe: ReadonlyArray<VerbrauchAufruf>): boolean {
  return aufrufe.some((a) => a.zeilen.some((z) => z.einheit === 'sekunden'))
}

/** Gemessene Dauer eines Jobs in Sekunden; `null`, wenn sie nicht vollstaendig gemessen ist. */
function jobSekunden(aufrufe: ReadonlyArray<VerbrauchAufruf>): number | null {
  let summe = 0
  for (const aufruf of aufrufe) {
    const zeilen = aufruf.zeilen.filter((z) => z.einheit === 'sekunden')
    if (zeilen.length === 0) continue
    if (aufruf.ausSpeicher === true || aufruf.kostenStatus === 'aus_speicher') return null
    for (const zeile of zeilen) {
      if (zeile.gescheitert || !(zeile.menge > 0)) return null
      summe += zeile.menge
    }
  }
  return summe > 0 ? summe : null
}

/** Bildet das Verhaeltnis Sekunden je Zeichen. Leere Stichprobe → `sekundenJeZeichen: null`, nie ein Vorgabewert. */
export function sekundenJeZeichen(messungen: ReadonlyArray<DauerMessung>): DauerVerhaeltnis {
  const nichtGezaehlt = { ohneQuelle: 0, ohneUmfang: 0, unvollstaendig: 0, mehrfachGemessen: 0 }
  const jeQuelle = new Map<string, { libraryId: string; sekunden: number; zeichen: number }>()
  for (const m of messungen) {
    if (!hatSekundenZeilen(m.aufrufe)) continue
    if (m.sourceItemId === null) { nichtGezaehlt.ohneQuelle += 1; continue }
    if (m.zeichen === null || !(m.zeichen > 0)) { nichtGezaehlt.ohneUmfang += 1; continue }
    const sekunden = jobSekunden(m.aufrufe)
    if (sekunden === null) { nichtGezaehlt.unvollstaendig += 1; continue }
    const schluessel = `${m.libraryId}\u0000${m.sourceItemId}`
    const vorhanden = jeQuelle.get(schluessel)
    if (vorhanden) nichtGezaehlt.mehrfachGemessen += 1
    if (!vorhanden || sekunden > vorhanden.sekunden) jeQuelle.set(schluessel, { libraryId: m.libraryId, sekunden, zeichen: m.zeichen })
  }
  const werte = [...jeQuelle.values()]
  const sekunden = werte.reduce((s, w) => s + w.sekunden, 0)
  const zeichen = werte.reduce((s, w) => s + w.zeichen, 0)
  return {
    sekundenJeZeichen: zeichen > 0 ? sekunden / zeichen : null,
    benutzbar: werte.length >= STICHPROBE_MIN_JOBS,
    mindestJobs: STICHPROBE_MIN_JOBS,
    stichprobe: { jobs: werte.length, sekunden, zeichen, libraries: new Set(werte.map((w) => w.libraryId)).size },
    nichtGezaehlt,
  }
}

/** Geschaetzte Dauer einer Aufnahme mit dem Preis je Sekunde — oder der Grund, warum sie je Dokument bleibt. */
export type AbgeleiteteDauer = { sekunden: number; preis: EinheitsPreis } | { grund: RueckfallGrund }

/**
 * Dauer einer Aufnahme OHNE gespeicherte Dauer aus der Laenge ihres Transkripts.
 * Ohne Preis je Sekunde gibt es nichts abzuleiten: Es bleibt beim Preis je
 * Dokument, mit Grund — kein Ersatzpreis.
 */
export function dauerAusTranskript(
  q: { transkriptZeichen: number | null; transkriptGrund?: RueckfallGrund },
  preise: ReadonlyArray<EinheitsPreis>,
  dauer: DauerVerhaeltnis | undefined,
): AbgeleiteteDauer {
  const preis = findePreis(preise, 'extraktion', null, 'sekunden')
  if (preis === null) return { grund: 'ohne_sekundenpreis' }
  if (q.transkriptZeichen === null || !(q.transkriptZeichen > 0)) return { grund: q.transkriptGrund ?? 'umfang_unbekannt' }
  if (dauer === undefined || dauer.sekundenJeZeichen === null) return { grund: 'ohne_dauerverhaeltnis' }
  if (!dauer.benutzbar) return { grund: 'stichprobe_zu_klein' }
  return { sekunden: q.transkriptZeichen * dauer.sekundenJeZeichen, preis }
}
