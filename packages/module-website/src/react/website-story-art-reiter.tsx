'use client'

/**
 * Die Arten der Antwort als Reiter am Anfang der Antwort (Owner 01.12.2026, Figma-Konzept
 * Variante A): Sie stehen dort, wo sonst das Wort „Antwort" steht, und wirken als Titel — die
 * geltende Art fett mit Akzent-Strich, ein Tipp auf eine andere stellt die sichtbare Frage in
 * dieser Art neu. So sieht der Besucher die Moeglichkeiten sofort, ohne den Dialog „Antworten
 * anpassen" zu oeffnen (dort bleibt der Abschnitt „Art der Antwort" stehen).
 *
 * Unter den Reitern steht klein die Beschreibung der geltenden Art (Owner 01.12.2026): Der Tooltip
 * allein ist auf dem Telefon nicht erreichbar. Dahinter das i-Symbol der Prompt-Info.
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
  /** Hinter der Erklaerung: das i-Symbol der Prompt-Info (`website-story-prompt-info.tsx`). */
  info?: React.ReactNode
}

export function StoryArtReiter({ reiter, gesperrt, info }: StoryArtReiterProps): React.ReactElement {
  const { t } = useTranslation()
  const beschreibung = reiter.optionen.find((o) => o.aktiv)?.description
  return (
    <>
    <div
      role="tablist"
      aria-label={t('chat.perspectivePage.answerKindSectionTitle')}
      className={cn("-mt-2 flex", beschreibung || info ? "mb-1.5" : "mb-3", " flex-nowrap gap-4 overflow-x-auto border-b border-black/10 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden")}
      data-story-art-reiter
    >
      {reiter.optionen.map((o) => (
        <button
          key={o.name ?? ''}
          type="button"
          role="tab"
          aria-selected={o.aktiv}
          disabled={gesperrt}
          title={o.description ?? o.label}
          onClick={() => { if (!o.aktiv) reiter.onWahl(o.name) }}
          className={cn(
            '-mb-px flex min-h-11 shrink-0 items-center whitespace-nowrap border-b-[3px] text-[15px] transition-colors disabled:opacity-60',
            o.aktiv ? 'font-bold text-neutral-900' : 'border-transparent font-semibold text-neutral-500 hover:text-neutral-900',
          )}
          style={o.aktiv ? { borderColor: 'var(--story-accent, currentColor)' } : undefined}
          data-story-art={o.name ?? ''}
        >
          {o.label}
        </button>
      ))}
    </div>
    {(beschreibung || info) && (
      <div className="mb-3 flex items-center gap-1">
        {beschreibung && <p className="min-w-0 text-xs leading-snug text-neutral-500" data-story-art-beschreibung>{beschreibung}</p>}
        {info}
      </div>
    )}
    </>
  )
}
