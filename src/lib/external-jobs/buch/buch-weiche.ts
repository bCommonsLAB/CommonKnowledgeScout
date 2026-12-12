/**
 * @fileoverview Weiche: Buch-Ablauf oder bisheriger Ein-Aufruf-Weg (Owner 12.12.2026).
 *
 * @description
 * Der Vorlagen-Schalter `chapters_from_source: true` ERLAUBT den Buch-Ablauf;
 * ob er laeuft, entscheidet das Dokument. Er laeuft nur, wenn
 * 1. das Transkript Seitenmarker traegt (`--- Seite N ---`),
 * 2. es laenger ist als ein Fenster (`chapters_window_chars`) — sonst sieht
 *    ein einziger Aufruf ohnehin das ganze Werk, und mehrere Aufrufe kosten
 *    nur Zeit und Geld,
 * 3. ein Inhaltsverzeichnis gefunden wird — Ueberschriften allein sind als
 *    Gerüst zu unzuverlaessig.
 * Sonst laeuft der bisherige Weg (ein Aufruf). Die Entscheidung und ihr
 * Grund stehen als Trace-Ereignis `buch_ablauf_entscheidung` im Job — eine
 * dokumentierte Regel, kein stilles Ausweichen.
 *
 * @module external-jobs/buch
 */

import { letzteSeite, seitenAusTranskript } from './buch-seiten'
import { findeInhaltsverzeichnis } from './buch-inhaltsverzeichnis'

export type WeichenGrund = 'buch' | 'keine_seitenmarker' | 'passt_in_ein_fenster' | 'kein_inhaltsverzeichnis'

export interface WeichenEntscheidung {
  buchAblauf: boolean
  grund: WeichenGrund
  /** Zeichen im Seitentext (ohne Marker); 0 ohne Seitenmarker. */
  zeichen: number
  seiten: number
  fensterZeichen: number
  /** Seiten des gefundenen Inhaltsverzeichnisses; null, wenn keines gesucht oder gefunden wurde. */
  verzeichnis: { vonSeite: number; bisSeite: number } | null
}

const HAT_SEITENMARKER = /^---\s*Seite\s*\d+\s*---\s*$/m

export function entscheideBuchAblauf(transkript: string, fensterZeichen: number): WeichenEntscheidung {
  const basis = { zeichen: 0, seiten: 0, fensterZeichen, verzeichnis: null }
  if (!HAT_SEITENMARKER.test(transkript)) return { ...basis, buchAblauf: false, grund: 'keine_seitenmarker' }
  const seiten = seitenAusTranskript(transkript)
  const zeichen = seiten.reduce((n, s) => n + s.text.length, 0)
  const mitUmfang = { ...basis, zeichen, seiten: letzteSeite(seiten) }
  if (zeichen <= fensterZeichen) return { ...mitUmfang, buchAblauf: false, grund: 'passt_in_ein_fenster' }
  const bereich = findeInhaltsverzeichnis(seiten)
  if (!bereich) return { ...mitUmfang, buchAblauf: false, grund: 'kein_inhaltsverzeichnis' }
  return { ...mitUmfang, buchAblauf: true, grund: 'buch', verzeichnis: { vonSeite: bereich.vonSeite, bisSeite: bereich.bisSeite } }
}

/** Klartext fuer Job-Log und Doku. */
export const WEICHEN_TEXT: Record<WeichenGrund, string> = {
  buch: 'Buch-Ablauf: Inhaltsverzeichnis gefunden, Werk länger als ein Fenster',
  keine_seitenmarker: 'ein Aufruf: das Transkript hat keine Seitenmarker',
  passt_in_ein_fenster: 'ein Aufruf: das Werk passt in ein Fenster',
  kein_inhaltsverzeichnis: 'ein Aufruf: kein Inhaltsverzeichnis gefunden',
}
