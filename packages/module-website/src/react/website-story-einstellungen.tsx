'use client'

/**
 * Die Einstellungen der Antwort waehrend des Rechnens (Owner 29.11.2026, nur Telefon-Vollbild):
 * unten rechts am Bildschirm, neben der Botschaft der Schritte. Winzige Labels nennen, womit gerade
 * gerechnet wird (Sprache, Laenge, Perspektive), daneben das Regler-Symbol. Die ganze Zeile ist EIN
 * Knopf und oeffnet den Dialog „Antworten anpassen" — die Wartezeit laesst sich nutzen; wer dort
 * etwas aendert, startet die laufende Frage neu (`useNeuStellen` mit `neuStarten`).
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

const LABEL = 'shrink-0 rounded-full border border-current/25 px-1.5 py-px text-[10px] leading-4'

export function StoryEinstellungenZeile({ perspektive, antwortLaenge, onClick }: StoryEinstellungenZeileProps): React.ReactElement {
  const { t } = useTranslation()
  // Was ueber Sprache und Laenge hinaus gewaehlt ist, zaehlt als Zahl — die Zeile bleibt kurz.
  const weitere = gewaehlt(perspektive.character).length + gewaehlt(perspektive.accessPerspective).length + (perspektive.socialContext !== 'undefined' ? 1 : 0)
  const sprache = t(`chat.languageLabels.${perspektive.targetLanguage}`)
  const laenge = t(`chat.answerLengthLabels.${antwortLaenge}`)
  return (
    <button
      type="button"
      onClick={onClick}
      title={t('website.story.anpassen')}
      aria-label={`${t('website.story.anpassen')}: ${sprache}, ${laenge}`}
      className="pointer-events-auto fixed bottom-0 right-0 z-30 flex max-w-[70vw] items-center gap-1 pl-2 pr-3 text-neutral-700 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      data-story-einstellungen
    >
      <span className={LABEL}>{sprache}</span>
      <span className={LABEL}>{laenge}</span>
      {weitere > 0 && <span className={LABEL}>+{weitere}</span>}
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"><SlidersHorizontal className="h-4 w-4" aria-hidden="true" /></span>
    </button>
  )
}
