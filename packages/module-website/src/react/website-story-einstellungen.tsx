'use client'

/**
 * Die Einstellungen der Antwort waehrend des Rechnens (Owner 29.11.2026, nur Telefon-Vollbild):
 * EINE Zeile ganz unten am Bildschirm, unter der Botschaft der Schritte: links nebeneinander die
 * Labels der gewaehlten Werte (`PerspektiveLabels` aus `@ks/module-story` — dieselbe Darstellung
 * wie im Fuss der Antwort), ganz rechts das Regler-Symbol. Die Zeile bricht nie um.
 *
 * Die ganze Zeile ist EIN Knopf und oeffnet den Dialog „Antworten anpassen" — die Wartezeit laesst
 * sich nutzen; wer dort etwas aendert, startet die laufende Frage neu (`useNeuStellen` mit `neuStarten`).
 */

import * as React from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { useTranslation } from '@ks/i18n/react'
import { PerspektiveLabels, type AntwortLaenge, type Perspektive } from '@ks/module-story/react'

export interface StoryEinstellungenZeileProps {
  perspektive: Perspektive
  antwortLaenge: AntwortLaenge
  onClick: () => void
}

export function StoryEinstellungenZeile({ perspektive, antwortLaenge, onClick }: StoryEinstellungenZeileProps): React.ReactElement {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      onClick={onClick}
      title={t('website.story.anpassen')}
      aria-label={t('website.story.anpassen')}
      className="pointer-events-auto fixed inset-x-0 bottom-0 z-30 flex items-center gap-2 pl-5 pr-3 text-left text-neutral-700 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      data-story-einstellungen
    >
      <PerspektiveLabels
        einzeilig className="flex-1"
        targetLanguage={perspektive.targetLanguage} antwortLaenge={antwortLaenge}
        character={perspektive.character} accessPerspective={perspektive.accessPerspective} socialContext={perspektive.socialContext}
      />
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"><SlidersHorizontal className="h-4 w-4" aria-hidden="true" /></span>
    </button>
  )
}
