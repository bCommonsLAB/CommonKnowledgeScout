/**
 * @fileoverview Welche Kapitel gelten nach einer Transformation (Befund 12.12.2026)?
 *
 * @description
 * Bis 12.12.2026 bevorzugte die Template-Phase beim Zusammenfuehren die
 * `chapters` der BESTEHENDEN Transformation vor denen der frischen
 * Modellantwort. Folge im Testfall (Buch, 385 Seiten): ein zweiter Lauf mit
 * anderem Modell und anderer Anweisung schrieb `chapters` zeichengleich aus
 * dem ersten Lauf zurueck, waehrend `toc` aus der neuen Antwort kam.
 *
 * Regel jetzt: Liefert der aktuelle Lauf Kapitel, gelten sie. Nur wenn er
 * keine liefert (Vorlage ohne Kapitelfeld, leere Antwort), bleiben die
 * bestehenden stehen — und die Herkunft wird gemeldet, nicht verschwiegen.
 *
 * @module external-jobs
 */

export type KapitelHerkunft = 'lauf' | 'bestehend' | 'keine'

export interface KapitelWahl {
  kapitel: Array<Record<string, unknown>> | undefined
  herkunft: KapitelHerkunft
  /** Anzahl der verworfenen bestehenden Kapitel (0, wenn keine ersetzt wurden). */
  ersetztBestehende: number
}

function nichtLeereListe(wert: unknown): wert is Array<Record<string, unknown>> {
  return Array.isArray(wert) && wert.length > 0
}

/**
 * Waehlt die Kapitel fuer das Frontmatter der neuen Transformation.
 *
 * @param ausLauf - `chapters` aus der Antwort dieses Laufs (Modell oder Buch-Ablauf)
 * @param bestehend - `chapters` der bestehenden Transformation derselben Vorlage
 */
export function waehleKapitel(ausLauf: unknown, bestehend: unknown): KapitelWahl {
  if (nichtLeereListe(ausLauf)) {
    return {
      kapitel: ausLauf,
      herkunft: 'lauf',
      ersetztBestehende: nichtLeereListe(bestehend) ? bestehend.length : 0,
    }
  }
  if (nichtLeereListe(bestehend)) return { kapitel: bestehend, herkunft: 'bestehend', ersetztBestehende: 0 }
  return { kapitel: undefined, herkunft: 'keine', ersetztBestehende: 0 }
}
