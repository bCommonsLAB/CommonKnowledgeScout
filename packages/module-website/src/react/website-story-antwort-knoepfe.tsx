'use client'

/**
 * Die Knopfzeile am Ende jeder Antwort der Fragen-Sektion (Owner 01.12.2026): „aus einer anderen
 * Perspektive neu generieren" (oeffnet den Dialog „Antworten anpassen") und daneben der Direktweg
 * in die andere Art der Antwort — bei zwei Arten stellt er dieselbe Frage mit einem Klick in der
 * jeweils anderen, beschriftet mit ihrer Bezeichnung; bei mehr als zwei oeffnet er den Dialog.
 *
 * Die Zeile bricht nie um: Steht nur EIN Knopf da, bleibt er wie bisher (28.11.2026) beschriftet.
 * Stehen zwei da, zeigen sie bei wenig Platz nur das Symbol — gemessen an der Breite der Zeile
 * (Container-Abfrage), nicht des Bildschirms; der Text steht dann im Tooltip (`title`).
 */

import * as React from 'react'
import { LayoutList, RefreshCw } from 'lucide-react'
import { useTranslation } from '@ks/i18n/react'
import { cn } from '@ks/util'
import type { AndereArtKnopf } from './use-antwort-art'

export interface StoryAntwortKnoepfeProps {
  /** Dialog „Antworten anpassen" oeffnen; fehlt ohne Dialog des Gastgebers. */
  onAnpassen?: () => void
  /** Direktweg in die andere Art der Antwort; fehlt ohne Auswahl. */
  andereArt?: AndereArtKnopf | null
  gesperrt: boolean
}

const KNOPF = 'flex min-h-11 items-center justify-center gap-2 rounded-full text-sm font-semibold transition-colors disabled:opacity-50'
const DUNKEL = 'bg-neutral-900 text-white hover:bg-neutral-700'
const HELL = 'border border-neutral-900 text-neutral-900 hover:bg-neutral-100'
/** In der Zweier-Zeile: Text erst ab genug Breite der Zeile, sonst nur das Symbol. */
const TEXT_SCHMAL = 'hidden min-w-0 truncate @xl:inline'
const IN_ZEILE = 'min-w-11 shrink px-3 @xl:px-5'

export function StoryAntwortKnoepfe({ onAnpassen, andereArt, gesperrt }: StoryAntwortKnoepfeProps): React.ReactElement | null {
  const { t } = useTranslation()
  if (!onAnpassen && !andereArt) return null
  const zwei = Boolean(onAnpassen && andereArt)
  const perspektive = t('website.story.neuPerspektive')
  return (
    <div className="@container mt-4" data-story-antwort-knoepfe>
      <div className="flex flex-nowrap items-center gap-2">
        {onAnpassen && (
          <button
            type="button" onClick={onAnpassen} disabled={gesperrt} title={perspektive} aria-label={perspektive}
            className={cn(KNOPF, DUNKEL, zwei ? IN_ZEILE : 'w-full px-5 py-2.5 text-left sm:w-auto')}
            data-story-neu-perspektive-knopf
          >
            <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className={zwei ? TEXT_SCHMAL : undefined}>{perspektive}</span>
          </button>
        )}
        {andereArt && (
          <button
            type="button" onClick={andereArt.onClick} disabled={gesperrt} title={andereArt.titel} aria-label={andereArt.titel}
            className={cn(KNOPF, HELL, zwei ? IN_ZEILE : 'min-w-0 px-5 py-2.5')}
            data-story-andere-art-knopf={andereArt.direkt ? 'direkt' : 'dialog'}
          >
            <LayoutList className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className={zwei ? TEXT_SCHMAL : 'min-w-0 truncate'}>{andereArt.label}</span>
          </button>
        )}
      </div>
    </div>
  )
}
