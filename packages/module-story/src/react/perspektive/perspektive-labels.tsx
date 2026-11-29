'use client'

/**
 * Die Einstellungen einer Antwort als winzige Labels (Owner 29.11.2026) — EINE Darstellung fuer
 * alle Stellen: die Zeile waehrend des Rechnens (Fragen-Sektion der Website) und der Fuss jeder
 * Antwort (Website, Story-Modus, Chat).
 *
 * Die Labels nennen nur WERTE, nie die Frage dazu („DE", nicht „Sprache: Deutsch"): die Sprache als
 * Kuerzel, die Laenge, die gewaehlten Werte der Perspektive. Was nicht festgelegt ist („undefined"),
 * erscheint nicht. Die ausgeschriebene Bezeichnung steht im `title` jedes Labels.
 *
 * - `einzeilig`: eine Zeile, die nie umbricht; je Mehrfach-Feld nur der erste Wert, bei mehreren
 *   mit „…" dahinter. Was nicht passt, wird abgeschnitten.
 * - sonst: jeder gewaehlte Wert ein eigenes Label, die Zeile bricht um.
 */

import { useTranslation } from '@ks/i18n/react'
import { gewaehlt } from './regeln'

export interface PerspektiveLabelsProps {
  /** Antwortsprache; `global` meint die Sprache der Oberflaeche. */
  targetLanguage?: string
  antwortLaenge?: string
  character?: readonly string[]
  accessPerspective?: readonly string[]
  socialContext?: string
  /** Weitere fertige Werte hinter der Perspektive (z. B. Methode, Modell), mit ausgeschriebener Bezeichnung fuer den `title`. */
  weitere?: ReadonlyArray<{ wert: string; titel: string }>
  einzeilig?: boolean
  className?: string
}

export interface PerspektiveLabel { wert: string; titel: string }

/** Erster gewaehlter Wert eines Mehrfach-Felds, mit „…" bei weiteren; ohne Wahl nichts. */
export function ersterMitRest(texte: readonly string[]): string | null {
  if (texte.length === 0) return null
  return texte.length > 1 ? `${texte[0]} …` : texte[0]
}

type Uebersetzer = (key: string, params?: Record<string, string | number>) => string

/** Die Labels in ihrer Reihenfolge. Reine Funktion, getrennt pruefbar. */
export function perspektiveLabels(p: Omit<PerspektiveLabelsProps, 'className'>, t: Uebersetzer, locale: string): PerspektiveLabel[] {
  const out: PerspektiveLabel[] = []
  if (p.targetLanguage) {
    // `global` ist kein Wert fuer den Leser: es gilt die Sprache der Oberflaeche.
    const code = p.targetLanguage === 'global' ? locale : p.targetLanguage
    out.push({ wert: code.toUpperCase(), titel: `${t('configDisplay.language')} ${t(`chat.languageLabels.${code}`)}` })
  }
  if (p.antwortLaenge) out.push({ wert: t(`chat.answerLengthLabels.${p.antwortLaenge}`), titel: `${t('configDisplay.answerLength')} ${t(`chat.answerLengthLabels.${p.antwortLaenge}`)}` })
  const mehrfach = (werte: readonly string[] | undefined, schluessel: string, frage: string) => {
    const texte = gewaehlt([...(werte ?? [])]).map((v) => t(`${schluessel}.${v}`))
    if (texte.length === 0) return
    const titel = `${t(frage)} ${texte.join(', ')}`
    if (p.einzeilig) out.push({ wert: ersterMitRest(texte) ?? texte[0], titel })
    else for (const wert of texte) out.push({ wert, titel })
  }
  mehrfach(p.character, 'chat.characterLabels', 'configDisplay.character')
  mehrfach(p.accessPerspective, 'chat.accessPerspectiveLabels', 'configDisplay.accessPerspective')
  if (p.socialContext && p.socialContext !== 'undefined') {
    const wert = t(`chat.socialContextLabels.${p.socialContext}`)
    out.push({ wert, titel: `${t('configDisplay.context')} ${wert}` })
  }
  for (const w of p.weitere ?? []) out.push(w)
  return out
}

const LABEL = 'max-w-[11rem] shrink-0 truncate rounded-full border border-current/25 px-1.5 py-px text-[10px] leading-4'

export function PerspektiveLabels(p: PerspektiveLabelsProps) {
  const { t, locale } = useTranslation()
  const labels = perspektiveLabels(p, t, locale)
  if (labels.length === 0) return null
  return (
    <span className={`flex min-w-0 items-center gap-1 ${p.einzeilig ? 'overflow-hidden' : 'flex-wrap'} ${p.className ?? ''}`} data-perspektive-labels>
      {labels.map((l, k) => <span key={k} className={LABEL} title={l.titel}>{l.wert}</span>)}
    </span>
  )
}
