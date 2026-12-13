/**
 * @fileoverview Vorgelegte Antwort gegen Vorlage und Transkript pruefen.
 *
 * @description
 * EINE Pruefung fuer zwei Aufrufer: das Werkzeug `transformation_vorlegen`
 * (lehnt vor dem Job ab, der Agent sieht die Liste sofort) und die
 * Template-Phase (massgeblich; laesst den Job mit denselben Meldungen
 * scheitern). Die Weiche des Buch-Ablaufs entscheidet hier wie beim Lauf mit
 * dem Secretary — der Agent kann den Weg nicht waehlen.
 *
 * Reine Funktion, kein I/O.
 *
 * @module external-jobs/vorgelegt
 */

import { extractFixedFieldsFromTemplate } from '@/lib/external-jobs/phase-template/extract-meta'
import { extractPlaceholders } from '@/lib/templates/placeholders'
import { normalizeStructuredData } from '@/lib/external-jobs/template-normalisierung'
import { buchAblaufAn, fensterZeichenAusVorlage } from '@/lib/external-jobs/buch/buch-antworten'
import { STANDARD_FENSTER_ZEICHEN } from '@/lib/external-jobs/buch/buch-fenster'
import { entscheideBuchAblauf, WEICHEN_TEXT, type WeichenEntscheidung } from '@/lib/external-jobs/buch/buch-weiche'
import { vorlageFuerGanzes } from '@/lib/external-jobs/buch/buch-ganzes'
import { buchAusVorgelegtem } from '@/lib/external-jobs/buch/buch-vorgelegt'
import type { BuchErgebnis } from '@/lib/external-jobs/buch/buch-ergebnis'
import type { BuchPlan } from '@/lib/external-jobs/buch/buch-plan'
import type { VorgelegteAntwort } from './vorgelegte-antwort'

export interface VorlagenWeg {
  /** Vorlage traegt `chapters_from_source: true`. */
  buchVorlage: boolean
  /** Entscheidung der Weiche; null ohne Buch-Vorlage. */
  weiche: WeichenEntscheidung | null
  fensterZeichen: number
  /** Vorlage, gegen die geantwortet wird (im Buch-Ablauf: ohne chapters/toc/coverImageUrl, mit Hinweis). */
  vorlage: string
  /** Felder, die die Antwort tragen soll. */
  felder: string[]
}

/** Felder mit Frage (`{{key|frage}}`) in Frontmatter und Body, ohne den Systemprompt. */
export function felderDerVorlage(vorlage: string): string[] {
  const ohnePrompt = vorlage.split(/^---\s*systemprompt\b/im)[0]
  return [...new Set(extractPlaceholders(ohnePrompt).map((h) => h.key))]
}

/** Welchen Weg nimmt dieses Transkript mit dieser Vorlage — und gegen welche Vorlage wird geantwortet? */
export function bestimmeVorlagenWeg(vorlage: string, transkript: string): VorlagenWeg {
  const feste = extractFixedFieldsFromTemplate(vorlage)
  const buchVorlage = buchAblaufAn(feste)
  const fensterZeichen = fensterZeichenAusVorlage(feste) ?? STANDARD_FENSTER_ZEICHEN
  const weiche = buchVorlage ? entscheideBuchAblauf(transkript, fensterZeichen) : null
  const wirksam = weiche?.buchAblauf ? vorlageFuerGanzes(vorlage).content : vorlage
  return { buchVorlage, weiche, fensterZeichen, vorlage: wirksam, felder: felderDerVorlage(wirksam) }
}

export interface VorgelegtPruefung {
  weg: VorlagenWeg
  /** Bereinigte Felder (wie `structured_data` nach der Normalisierung); null bei Fehlern. */
  felder: Record<string, unknown> | null
  buch: BuchErgebnis | null
  plan: BuchPlan | null
  fehler: string[]
  hinweise: string[]
}

function istLeer(wert: unknown): boolean {
  return wert === undefined || wert === null || (typeof wert === 'string' && wert.trim() === '') || (Array.isArray(wert) && wert.length === 0)
}

export function pruefeVorgelegteAntwort(a: {
  vorlage: string
  transkript: string
  antwort: VorgelegteAntwort
  kurzAnnehmen: boolean
}): VorgelegtPruefung {
  const weg = bestimmeVorlagenWeg(a.vorlage, a.transkript)
  const fehler: string[] = []
  const hinweise: string[] = []
  const erlaubt = new Set(weg.felder)

  const unbekannt = Object.keys(a.antwort.felder).filter((k) => !erlaubt.has(k))
  if (unbekannt.length > 0) {
    fehler.push(`Felder, nach denen die Vorlage nicht fragt: ${unbekannt.join(', ')}. Feste Felder setzt die Vorlage selbst${weg.weiche?.buchAblauf ? '; chapters, toc und coverImageUrl setzt der Buch-Ablauf' : ''}.`)
  }
  const gefuellt = weg.felder.filter((k) => !istLeer(a.antwort.felder[k]))
  if (gefuellt.length === 0) fehler.push('Die Antwort füllt kein einziges Feld der Vorlage.')
  const leer = weg.felder.filter((k) => istLeer(a.antwort.felder[k]))
  if (leer.length > 0 && gefuellt.length > 0) hinweise.push(`Felder der Vorlage ohne Wert: ${leer.join(', ')}.`)

  let buch: BuchErgebnis | null = null
  let plan: BuchPlan | null = null
  if (weg.weiche?.buchAblauf) {
    if (!a.antwort.buch) {
      fehler.push(`${WEICHEN_TEXT[weg.weiche.grund]} — die Antwort braucht den Block "buch" (verzeichnis, zusammenfassungen). Plan mit transformation_vorbereiten holen.`)
    } else {
      const vorgelegt = buchAusVorgelegtem(a.transkript, a.antwort.buch, weg.fensterZeichen, a.kurzAnnehmen)
      plan = vorgelegt.plan
      buch = vorgelegt.ergebnis
      fehler.push(...vorgelegt.fehler)
    }
  } else if (a.antwort.buch) {
    const grund = weg.weiche ? WEICHEN_TEXT[weg.weiche.grund] : 'Die Vorlage hat keinen Buch-Ablauf (chapters_from_source fehlt)'
    fehler.push(`${grund} — der Block "buch" ist hier nicht zulässig; nur "felder" vorlegen.`)
  }

  const felder = fehler.length === 0 ? (normalizeStructuredData(a.antwort.felder) as Record<string, unknown> | null) : null
  return { weg, felder, buch: fehler.length === 0 ? buch : null, plan, fehler, hinweise }
}
