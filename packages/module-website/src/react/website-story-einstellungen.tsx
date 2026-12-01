'use client'

/**
 * Die Einstellungen der Antwort als EINE Zeile (Owner 29.11.2026; seit 01.12.2026 immer sichtbar,
 * auf jeder Breite — vor der Frage, waehrend des Rechnens und an der fertigen Antwort): links
 * nebeneinander die Labels der gewaehlten Werte (`PerspektiveLabels` aus `@ks/module-story` —
 * dieselbe Darstellung wie im Fuss der Antwort), ganz rechts das Regler-Symbol. Die Zeile bricht nie um.
 *
 * - `fest` (Telefon-Vollbild): ganz unten am Bildschirm. Beim Rechnen durchsichtig ueber dem
 *   Schwarm, sonst `deckend`, damit der Text der Antwort darunter durchlaufen kann.
 * - sonst: in der Seite, direkt unter der Fragebox.
 *
 * Die ganze Zeile ist EIN Knopf und oeffnet den Dialog „Antworten anpassen"; wer dort waehrend des
 * Rechnens etwas aendert, startet die laufende Frage neu (`useNeuStellen` mit `neuStarten`).
 */

import * as React from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { useTranslation } from '@ks/i18n/react'
import { cn } from '@ks/util'
import { PerspektiveLabels, type AntwortLaenge, type Perspektive } from '@ks/module-story/react'

export interface StoryEinstellungenZeileProps {
  perspektive: Perspektive
  antwortLaenge: AntwortLaenge
  /** Bezeichnung der geltenden Art der Antwort (01.12.2026); `null` ohne Auswahl. */
  antwortArt?: string | null
  onClick: () => void
  /** Am unteren Bildschirmrand (Telefon-Vollbild) statt in der Seite unter der Fragebox. */
  fest: boolean
  /** Nur mit `fest`: heller Grund hinter der Zeile (Text der Antwort laeuft darunter durch). */
  deckend?: boolean
}

export function StoryEinstellungenZeile({ perspektive, antwortLaenge, antwortArt, onClick, fest, deckend = false }: StoryEinstellungenZeileProps): React.ReactElement {
  const { t } = useTranslation()
  // Das Sprachmodell als letztes Label (Owner 01.12.2026): Kurzform ohne Anbieter, die ganze Kennung im Tooltip.
  const modell = perspektive.llmModel?.trim() ?? ''
  // Davor die Art der Antwort (01.12.2026), wenn die Library eine Auswahl hat.
  const weitere = [
    ...(antwortArt ? [{ wert: antwortArt, titel: `${t('configDisplay.answerKind')} ${antwortArt}` }] : []),
    ...(modell ? [{ wert: modell.slice(modell.lastIndexOf('/') + 1) || modell, titel: `${t('configDisplay.llmModel')} ${modell}` }] : []),
  ]
  return (
    <button
      type="button"
      onClick={onClick}
      title={t('website.story.anpassen')}
      aria-label={t('website.story.anpassen')}
      className={cn(
        'pointer-events-auto flex items-center gap-2 text-left text-neutral-700',
        fest
          ? cn('fixed inset-x-0 bottom-0 z-30 pl-5 pr-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]', deckend && 'border-t border-black/5 bg-white/90 pt-1 backdrop-blur-sm')
          : 'mt-2 w-full rounded-full pl-4 pr-1 transition-colors hover:text-neutral-900 sm:pl-5',
      )}
      data-story-einstellungen={fest ? 'fest' : 'seite'}
    >
      <PerspektiveLabels
        einzeilig className="flex-1"
        targetLanguage={perspektive.targetLanguage} antwortLaenge={antwortLaenge}
        character={perspektive.character} accessPerspective={perspektive.accessPerspective} socialContext={perspektive.socialContext}
        weitere={weitere}
      />
      <span className="ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-full"><SlidersHorizontal className="h-4 w-4" aria-hidden="true" /></span>
    </button>
  )
}
