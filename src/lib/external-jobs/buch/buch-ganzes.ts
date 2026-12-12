/**
 * @fileoverview Der Aufruf fuer das GANZE Werk im Buch-Ablauf.
 *
 * @description
 * Die Vorlage der Library bleibt zustaendig fuer Metadaten, summary, teaser
 * und bodyResponse — auch fuer deren Gliederung (Owner 12.12.2026: keine
 * feste Gliederung im Code). Fuer diesen Aufruf werden aus ihr die Felder
 * entfernt, die der Ablauf selbst setzt (chapters, toc, coverImageUrl), und
 * ein Hinweis zur Form der Eingabe angehaengt.
 *
 * Danach setzt `wendeBuchErgebnisAn` Kapitel, Verzeichnis und Seitenzahl aus
 * dem Ablauf und verwirft ein Titelbild des Modells: Bilder sind Sache der
 * Pipeline (Owner 11.10.2026); im Testfall hatte das Modell das
 * Creative-Commons-Logo aus dem Impressum gewaehlt.
 *
 * @module external-jobs/buch
 */

import { removeTemplateFrontmatterField } from '@/lib/templates/template-field-check'
import { HINWEIS_GANZES } from './buch-vorlagen'
import type { BuchErgebnis } from './buch-ablauf'

/** Felder, die der Buch-Ablauf selbst setzt. */
export const VOM_ABLAUF_GESETZT = ['chapters', 'toc', 'coverImageUrl'] as const

export function vorlageFuerGanzes(vorlage: string): { content: string; entfernt: string[] } {
  let content = vorlage
  const entfernt: string[] = []
  for (const feld of VOM_ABLAUF_GESETZT) {
    const r = removeTemplateFrontmatterField(content, feld)
    content = r.content
    if (r.removed) entfernt.push(feld)
  }
  return { content: `${content.trimEnd()}${HINWEIS_GANZES}`, entfernt }
}

/** true, wenn die Bildadresse im Fliesstext des Transkripts steht (eingebettetes Seitenbild, kein Umschlag). */
export function istBildAusDemText(adresse: string, transkript: string): boolean {
  const a = adresse.trim()
  // Adresse im Link-Teil „(…)" oder Bildname im Alternativtext „![…]":
  // Die Extraktion schreibt „![img-0.jpeg](https://…/a1b2.jpeg)"; ein altes
  // Cover kann unter beiden Formen im Frontmatter stehen.
  return a.length > 0 && (transkript.includes(`(${a})`) || transkript.includes(`![${a}]`))
}

/**
 * Entfernt ein Cover, das nur ein Bild aus dem Fliesstext ist (etwa ein
 * Lizenz-Logo im Impressum), samt Vorschaubild. Noetig, weil die
 * Template-Phase das Frontmatter der alten Transformation einmischt: ein
 * frueher falsch gesetztes Cover kaeme sonst immer wieder (Prueflauf
 * 12.12.2026). Liefert das entfernte Cover, sonst null.
 */
export function entferneTextbildAlsCover(meta: Record<string, unknown>, transkript: string): string | null {
  const cover = meta.coverImageUrl
  if (typeof cover !== 'string' || !istBildAusDemText(cover, transkript)) return null
  delete meta.coverImageUrl
  delete meta.coverThumbnailUrl
  return cover
}

export interface BuchAnwendung {
  meta: Record<string, unknown>
  /** Vom Modell gesetztes, verworfenes Titelbild (null: keines). */
  verworfenesCover: string | null
}

/**
 * Setzt chapters, toc und pages aus dem Ablauf. Ein coverImageUrl des
 * Modells wird verworfen; steht auf Seite 1 ein Bild (Scan), ist es der
 * Umschlag. Sonst bleibt das Feld leer und die Pipeline entscheidet
 * (bestehendes Cover, Seitenbild, erzeugtes Cover).
 */
export function wendeBuchErgebnisAn(meta: Record<string, unknown>, ergebnis: BuchErgebnis): BuchAnwendung {
  const out: Record<string, unknown> = { ...meta, chapters: ergebnis.chapters, toc: ergebnis.toc, pages: ergebnis.pages }
  const cover = typeof out.coverImageUrl === 'string' && out.coverImageUrl.trim() ? out.coverImageUrl.trim() : null
  delete out.coverImageUrl
  if (ergebnis.umschlag) out.coverImageUrl = ergebnis.umschlag
  return { meta: out, verworfenesCover: cover !== ergebnis.umschlag ? cover : null }
}
