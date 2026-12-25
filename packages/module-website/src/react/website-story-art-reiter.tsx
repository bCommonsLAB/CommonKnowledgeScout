'use client'

/**
 * Die Arten der Antwort als Reiter am Anfang der Antwort (Owner 01.12.2026, Figma-Konzept
 * Variante A): Sie stehen dort, wo sonst das Wort „Antwort" steht, und wirken als Titel — die
 * geltende Art fett mit Akzent-Strich, ein Tipp auf eine andere stellt die sichtbare Frage in
 * dieser Art neu. So sieht der Besucher die Moeglichkeiten sofort, ohne den Dialog „Antworten
 * anpassen" zu oeffnen (dort bleibt der Abschnitt „Art der Antwort" stehen).
 *
 * Unter JEDEM Reiter steht seine Erklaerung (Owner 26.12.2026): Wer nur die geltende versteht, weiss
 * nicht, wozu er wechseln soll. Auf dem Telefon ist dafuer kein Platz nebeneinander — dort steht die
 * Erklaerung der geltenden Art in voller Breite darunter. Neben dem geltenden Namen das i-Symbol.
 *
 * Die Zeile bricht nie um: Bei vielen oder langen Bezeichnungen laeuft sie nach rechts aus dem
 * Bild und laesst sich wischen. Tippziel 44 px hoch.
 */

import * as React from 'react'
import { useTranslation } from '@ks/i18n/react'
import { cn } from '@ks/util'
import type { AntwortArtReiter } from './use-antwort-art'

export interface StoryArtReiterProps {
  reiter: AntwortArtReiter
  /** Eine Frage laeuft: kein Wechsel. */
  gesperrt: boolean
  /** Neben dem geltenden Namen: das i-Symbol der Prompt-Info (`website-story-prompt-info.tsx`). */
  info?: React.ReactNode
}

export function StoryArtReiter({ reiter, gesperrt, info }: StoryArtReiterProps): React.ReactElement {
  const { t } = useTranslation()
  const id = React.useId()
  const beschreibung = reiter.optionen.find((o) => o.aktiv)?.description
  return (
    <>
      <div
        role="tablist"
        aria-label={t('chat.perspectivePage.answerKindSectionTitle')}
        className={cn('-mt-2 flex flex-nowrap gap-4 overflow-x-auto [scrollbar-width:none] sm:mb-4 sm:gap-6 [&::-webkit-scrollbar]:hidden', beschreibung ? 'mb-2' : 'mb-3')}
        data-story-art-reiter
      >
        {reiter.optionen.map((o, i) => (
          <div key={o.name ?? ''} role="presentation" className="relative flex shrink-0 flex-col sm:min-w-48 sm:flex-1">
            <div className="flex min-h-11 items-center gap-1">
              {/* Der Knopf deckt ueber `after` Name und Erklaerung; das i-Symbol liegt darueber. */}
              <button
                type="button"
                role="tab"
                aria-selected={o.aktiv}
                aria-describedby={o.description ? `${id}-${i}` : undefined}
                disabled={gesperrt}
                onClick={() => { if (!o.aktiv) reiter.onWahl(o.name) }}
                className={cn(
                  'min-h-11 whitespace-nowrap text-left text-[15px] outline-none transition-colors after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring disabled:opacity-60',
                  o.aktiv ? 'font-bold text-neutral-900' : 'font-semibold text-neutral-600 hover:text-neutral-900',
                )}
                data-story-art={o.name ?? ''}
              >
                {o.label}
              </button>
              {o.aktiv && info && <span className="relative z-10 flex shrink-0">{info}</span>}
            </div>
            {o.description && <p id={`${id}-${i}`} className="mb-2 hidden text-[13px] leading-snug text-neutral-600 sm:block" data-story-art-erklaerung>{o.description}</p>}
            {/* `span`: Mit Teppich verlieren alle `div` der Antwort Flaeche und Rand (`TEPPICH_KARTE`). */}
            <span aria-hidden="true" className={cn('mt-auto block h-[3px] rounded-full', !o.aktiv && 'bg-black/10')} style={o.aktiv ? { backgroundColor: 'var(--story-accent, currentColor)' } : undefined} />
          </div>
        ))}
      </div>
      {beschreibung && <p className="mb-3 text-[13px] leading-snug text-neutral-600 sm:hidden" data-story-art-beschreibung>{beschreibung}</p>}
    </>
  )
}
