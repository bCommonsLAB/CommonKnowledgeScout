'use client'

/**
 * Die Weiche vor der ersten Antwort (Owner 25.12.2026, Figma-Konzept „Art der Antwort", Bild 1
 * und 4): je Art der Antwort eine Karte mit Name und Erklaerung. Ein Klick auf die Karte waehlt die
 * Art und startet die Antwort; das i-Symbol zeigt vorher, wie die Frage gestellt wird — dasselbe
 * Fenster wie an der Antwort.
 */

import * as React from 'react'
import { useTranslation } from '@ks/i18n/react'
import { promptVorschauAdresse, type AnfrageRahmen } from '@ks/module-story/react'
import type { InstanceApi } from '@ks/api-client'
import { StoryPromptInfo } from './website-story-prompt-info'
import { WeicheBild, weicheBildArt } from './website-story-weiche-bild'
import type { AntwortArtStand } from './use-antwort-art'

export interface StoryWeicheProps {
  libraryId: string
  instanz: InstanceApi
  art: AntwortArtStand
  /** Was in der Fragebox steht — damit baut die Vorschau den Text. */
  frage: string
  /** Einstellungen, mit denen gefragt wuerde; den Regelsatz setzt jede Karte selbst. */
  rahmen: Omit<AnfrageRahmen, 'regelsatz' | 'chatId'>
  headers: Record<string, string>
}

export function StoryWeiche({ libraryId, instanz, art, frage, rahmen, headers }: StoryWeicheProps): React.ReactElement {
  const { t } = useTranslation()
  const id = React.useId()
  const kopf = React.useRef<HTMLHeadingElement>(null)
  const optionen = art.reiter?.optionen ?? []
  // Bilder nur, wenn jede Art eines hat — eine Karte ohne Bild neben anderen saehe kaputt aus.
  const mitBild = optionen.every((o) => weicheBildArt(o.name) !== null)

  // Der Fokus geht zur Weiche: Vorleser nennen sie, auf dem Telefon weicht die Tastatur.
  React.useEffect(() => {
    kopf.current?.focus({ preventScroll: true })
    kopf.current?.closest('[data-story-weiche]')?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
  }, [])

  return (
    <div role="group" aria-labelledby={`${id}-titel`} className="mt-6" data-story-weiche>
      <h3 ref={kopf} id={`${id}-titel`} tabIndex={-1} className="text-xl font-semibold leading-snug text-neutral-900 outline-none sm:text-2xl">{t('website.story.weicheTitel')}</h3>
      <p className="mt-1 text-sm text-neutral-600">{t('website.story.weicheHilfe')}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 sm:gap-5">
        {optionen.map((o, i) => {
          const bild = mitBild ? weicheBildArt(o.name) : null
          return (
            <div
              key={o.name ?? ''}
              className="relative rounded-2xl border border-black/10 bg-white p-4 transition-colors focus-within:border-[color:var(--site-accent)] hover:border-[color:var(--site-accent)]"
              data-story-weiche-karte={o.name ?? ''}
            >
              {bild && <WeicheBild art={bild} />}
              <div className="flex items-center justify-between gap-2">
                {/* Der Knopf deckt ueber `after` die ganze Karte; das i-Symbol liegt darueber. */}
                <button
                  type="button"
                  onClick={() => art.waehlen(o.name)}
                  aria-describedby={o.description ? `${id}-${i}` : undefined}
                  className="min-w-0 text-left text-lg font-semibold text-neutral-900 outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
                >
                  {o.label}
                </button>
                <span className="relative z-10 flex shrink-0">
                  <StoryPromptInfo
                    instanz={instanz} libraryId={libraryId} headers={headers} bezeichnung={o.label}
                    quelle={{ art: 'vorschau', adresse: promptVorschauAdresse(libraryId, { ...rahmen, chatId: null, regelsatz: o.name ?? undefined }), frage, antwortLaenge: rahmen.antwortLaenge }}
                  />
                </span>
              </div>
              {o.description && <p id={`${id}-${i}`} className="mt-1 text-[15px] leading-snug text-neutral-600">{o.description}</p>}
            </div>
          )
        })}
      </div>
      <p className="mt-4 text-sm text-neutral-600">{t('website.story.weicheHinweis')}</p>
    </div>
  )
}
