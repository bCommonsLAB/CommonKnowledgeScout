/**
 * @fileoverview Prüfschritt: die fertige Gliederung auf Unstimmigkeiten durchsehen.
 *
 * @description
 * Owner 13.12.2026: Die Schritte davor sind Regeln (Seiten finden, Fenster
 * schneiden) — sie merken nicht, wenn das Ergebnis keinen Sinn ergibt. Im
 * Befund vom selben Tag begann ein Kapitel zwei Seiten zu spät (Kopfzeile
 * als Überschrift gelesen), und ein Teil aus lauter Listen bekam eine
 * Zusammenfassung, die nur die Titel seiner Unterkapitel nacherzählte.
 *
 * Ein Aufruf bekommt die Gliederung mit Seiten und Zusammenfassungen und die
 * Liste der weggelassenen Einträge — am Ende des Buch-Ablaufs und ebenso
 * nach dem einen Aufruf, wenn eine Buch-Vorlage ohne Buch-Ablauf lief
 * (buch-ein-aufruf.ts): Die Nachkontrolle hängt an der Kapitelübersicht,
 * nicht an der Zahl der Fenster. Er MELDET
 * Auffälligkeiten; korrigiert wird nichts. Die Meldungen stehen im Job
 * (`buch_pruefung`, in `job_status` unter `befunde`), nicht im Dokument.
 *
 * Scheitert der Aufruf, läuft der Job weiter: Die Prüfung ist eine
 * zusätzliche Durchsicht, kein Teil des Ergebnisses. Das Scheitern steht als
 * Befund und im Ereignis — nie still.
 *
 * @module external-jobs/buch
 */

import type { GeruestEintrag } from './buch-geruest'
import type { Zusammenfassung } from './buch-eingaben'
import type { Gliederung, Weggelassen, WeglassGrund } from './buch-inhalt'
import { alsListe } from './buch-antworten'
import { rufeVorlage, type BuchRahmen } from './buch-aufrufe'
import { VORLAGE_PRUEFUNG } from './buch-vorlagen'

export interface Auffaelligkeit {
  order: number
  title: string
  hinweis: string
}

/** Ein Eintrag der Gliederung, wie ihn der Prüfaufruf sieht. */
export interface PruefZeile {
  order: number
  title: string
  level: number
  author: string
  /** null: keine Seitenangabe (Ein-Aufruf-Weg). */
  startPage: number | null
  endPage: number | null
  summary: string
}

export interface GliederungsPruefung {
  /** Zahl der durchgesehenen Einträge (Gliederung und Weggelassenes). */
  geprueft: number
  auffaelligkeiten: Auffaelligkeit[]
  /** Hinweise zur Antwort selbst (z. B. unbekannte Nummer). */
  befunde: string[]
  /** Ursache, wenn die Prüfung nicht gelaufen ist; sonst null. */
  fehler: string | null
}

/** Mehr Meldungen sind keine Durchsicht mehr, sondern Rauschen. */
export const MAX_AUFFAELLIGKEITEN = 40
const MAX_HINWEIS_ZEICHEN = 400

export const WEGLASS_TEXT: Record<WeglassGrund, string> = {
  ohne_inhalt: 'kein Fließtext (reine Liste oder kein Unterkapitel mit Inhalt)',
  zusammenfassung_fehlt: 'Zusammenfassung fehlgeschlagen',
  ohne_zusammenfassung: 'ohne Zusammenfassung geliefert',
}

/** Zeilen des Prüfaufrufs aus der Gliederung des Buch-Ablaufs. */
export function pruefZeilen(g: Gliederung, zusammenfassung: (e: GeruestEintrag) => Zusammenfassung | undefined): PruefZeile[] {
  return g.behalten.map((e) => ({
    order: e.order, title: e.title, level: e.level, author: e.author,
    startPage: e.startPage, endPage: e.endPage, summary: zusammenfassung(e)?.summary ?? '',
  }))
}

function seiten(von: number | null, bis: number | null, mitUmfang: boolean): string {
  if (von === null || bis === null) return 'Seiten unbekannt'
  return mitUmfang ? `S. ${von}–${bis}, ${bis - von + 1} Seiten` : `S. ${von}–${bis}`
}

/** Eingabe des Prüfaufrufs: Gliederung mit Zusammenfassungen, danach das Weggelassene. */
export function pruefEingabe(zeilen: PruefZeile[], weggelassen: Weggelassen[]): string {
  const gliederung = zeilen.map((z) => {
    const kopf = `[${z.order}] Ebene ${z.level} — ${z.title}${z.author ? ` — ${z.author}` : ''} (${seiten(z.startPage, z.endPage, true)})`
    return `${kopf}\n${z.summary || '(ohne Zusammenfassung)'}`
  })
  const weg = weggelassen.map((w) => `[${w.order}] Ebene ${w.level} — ${w.title} (${seiten(w.startPage, w.endPage, false)}) — ${WEGLASS_TEXT[w.grund]}`)
  return `# Gliederung\n\n${gliederung.join('\n\n')}\n\n# Weggelassen\n\n${weg.length > 0 ? weg.join('\n') : '(nichts)'}`
}

/**
 * Liest `auffaelligkeiten` aus der Antwort. Meldungen zu unbekannten
 * Nummern oder ohne Text werden verworfen und gemeldet.
 *
 * @throws wenn die Antwort kein Array `auffaelligkeiten` trägt.
 */
export function leseAuffaelligkeiten(
  meta: Record<string, unknown>, titel: ReadonlyMap<number, string>,
): { auffaelligkeiten: Auffaelligkeit[]; befunde: string[] } {
  const liste = alsListe(meta['auffaelligkeiten'])
  if (!liste) throw new Error('Die Antwort enthält kein Array „auffaelligkeiten".')
  const auffaelligkeiten: Auffaelligkeit[] = []
  let verworfen = 0
  for (const roh of liste) {
    const r = roh && typeof roh === 'object' && !Array.isArray(roh) ? (roh as Record<string, unknown>) : null
    const order = r ? Number(r.order) : NaN
    const hinweis = r && typeof r.hinweis === 'string' ? r.hinweis.replace(/\s+/g, ' ').trim() : ''
    const title = titel.get(order)
    if (title === undefined || !hinweis) {
      verworfen += 1
      continue
    }
    auffaelligkeiten.push({ order, title, hinweis: hinweis.slice(0, MAX_HINWEIS_ZEICHEN) })
  }
  const befunde: string[] = []
  if (verworfen > 0) befunde.push(`Prüfschritt: ${verworfen} Meldung(en) ohne Text oder zu einer unbekannten Nummer verworfen.`)
  if (auffaelligkeiten.length > MAX_AUFFAELLIGKEITEN) {
    befunde.push(`Prüfschritt: ${auffaelligkeiten.length} Auffälligkeiten gemeldet, die ersten ${MAX_AUFFAELLIGKEITEN} stehen im Job.`)
  }
  return { auffaelligkeiten: auffaelligkeiten.slice(0, MAX_AUFFAELLIGKEITEN), befunde }
}

/** Ein Aufruf über die fertige Gliederung. Wirft nicht: Ein Fehler steht in `fehler`. */
export async function pruefeGliederung(r: BuchRahmen, zeilen: PruefZeile[], weggelassen: Weggelassen[]): Promise<GliederungsPruefung> {
  const geprueft = zeilen.length + weggelassen.length
  const titel = new Map<number, string>([...zeilen, ...weggelassen].map((e) => [e.order, e.title] as const))
  try {
    const gelesen = leseAuffaelligkeiten(await rufeVorlage(r, VORLAGE_PRUEFUNG, pruefEingabe(zeilen, weggelassen)), titel)
    return { geprueft, auffaelligkeiten: gelesen.auffaelligkeiten, befunde: gelesen.befunde, fehler: null }
  } catch (fehler) {
    // Bewusst gefangen: Die Durchsicht ist Zusatz, ihr Ausfall darf das Buch nicht kosten. Gemeldet im Ereignis und als Befund.
    return { geprueft, auffaelligkeiten: [], befunde: [], fehler: fehler instanceof Error ? fehler.message : String(fehler) }
  }
}
