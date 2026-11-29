'use client'

/**
 * Die Einstellungen der Antwort waehrend des Rechnens (Owner 29.11.2026, nur Telefon-Vollbild):
 * EINE Zeile ganz unten am Bildschirm, unter der Botschaft der Schritte: links nebeneinander winzige
 * Labels mit den gewaehlten Werten, ganz rechts das Regler-Symbol. Die Labels nennen nur WERTE, nie
 * die Frage dazu („DE", nicht „Sprache: Deutsch"): die Sprache als Kuerzel, die Laenge, und je Feld
 * der Perspektive den ersten gewaehlten Wert — bei mehreren mit „…" dahinter. Was nicht festgelegt
 * ist, erscheint nicht. Die Zeile bricht nie um; was nicht passt, wird abgeschnitten.
 *
 * Die ganze Zeile ist EIN Knopf und oeffnet den Dialog „Antworten anpassen" — die Wartezeit laesst
 * sich nutzen; wer dort etwas aendert, startet die laufende Frage neu (`useNeuStellen` mit `neuStarten`).
 */

import * as React from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { useTranslation } from '@ks/i18n/react'
import { gewaehlt, type AntwortLaenge, type Perspektive } from '@ks/module-story/react'

export interface StoryEinstellungenZeileProps {
  perspektive: Perspektive
  antwortLaenge: AntwortLaenge
  onClick: () => void
}

const LABEL = 'max-w-[9rem] shrink-0 truncate rounded-full border border-current/25 px-1.5 py-px text-[10px] leading-4'

/** Erster gewaehlter Wert eines Mehrfach-Felds, mit „…" bei weiteren; ohne Wahl nichts. */
export function ersterMitRest(texte: readonly string[]): string | null {
  if (texte.length === 0) return null
  return texte.length > 1 ? `${texte[0]} …` : texte[0]
}

export function StoryEinstellungenZeile({ perspektive, antwortLaenge, onClick }: StoryEinstellungenZeileProps): React.ReactElement {
  const { t } = useTranslation()
  const sprache = t(`chat.languageLabels.${perspektive.targetLanguage}`)
  const labels = [
    perspektive.targetLanguage.toUpperCase(),
    t(`chat.answerLengthLabels.${antwortLaenge}`),
    ersterMitRest(gewaehlt(perspektive.character).map((v) => t(`chat.characterLabels.${v}`))),
    ersterMitRest(gewaehlt(perspektive.accessPerspective).map((v) => t(`chat.accessPerspectiveLabels.${v}`))),
    perspektive.socialContext !== 'undefined' ? t(`chat.socialContextLabels.${perspektive.socialContext}`) : null,
  ].filter((l): l is string => l !== null)
  return (
    <button
      type="button"
      onClick={onClick}
      title={t('website.story.anpassen')}
      aria-label={`${t('website.story.anpassen')}: ${[sprache, ...labels.slice(1)].join(', ')}`}
      className="pointer-events-auto fixed inset-x-0 bottom-0 z-30 flex items-center gap-2 pl-5 pr-3 text-left text-neutral-700 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      data-story-einstellungen
    >
      <span className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
        {labels.map((l, k) => <span key={k} className={LABEL}>{l}</span>)}
      </span>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"><SlidersHorizontal className="h-4 w-4" aria-hidden="true" /></span>
    </button>
  )
}
