'use client'

/**
 * Kopf ueber der Antwort (Owner 22.12.2026): „Antwort auf „<Frage>"" und das X zum Schliessen.
 * Die Fragebox ist editierbar — wer dort loescht oder Neues schreibt, sieht hier weiter,
 * worauf die Antwort antwortet.
 */

import { X } from 'lucide-react'
import { Button } from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'

export interface StoryAntwortKopfProps {
  frage: string
  /** Fehlt im Vollbild: dort gibt es schon ein Schliessen-Kreuz. */
  onSchliessen?: () => void
}

export function StoryAntwortKopf({ frage, onSchliessen }: StoryAntwortKopfProps) {
  const { t } = useTranslation()
  return (
    <div className="mb-3 flex items-start justify-between gap-3" data-story-antwort-kopf>
      <h3 className="min-w-0 break-words pt-2.5 text-base font-semibold leading-snug text-neutral-900 sm:pt-1.5">
        {t('website.story.antwortAuf', { frage })}
      </h3>
      {onSchliessen && (
        <Button type="button" variant="ghost" size="sm" className="h-11 w-11 shrink-0 p-0 text-neutral-500 sm:h-9 sm:w-9" title={t('website.story.antwortSchliessen')} aria-label={t('website.story.antwortSchliessen')} onClick={onSchliessen} data-story-antwort-schliessen>
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      )}
    </div>
  )
}
