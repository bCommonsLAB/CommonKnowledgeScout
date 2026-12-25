'use client'

/**
 * Abschnitt „Art der Antwort" im Dialog „Antworten anpassen" (Owner 01.12.2026): Der Besucher
 * waehlt, ob die Antwort nach einem benannten Regelsatz der Library aufgebaut wird (z. B. als
 * Einladung je Eintrag) oder als „Zusammenfassung" — die Standard-Antwort ohne Regelsatz,
 * die ueberall gleich heisst. Zur Wahl stehen nur Regelsaetze MIT Bezeichnung
 * (`antwortArtenAus` in `@ks/contracts`); der Gastgeber reicht den Abschnitt nur herein, wenn es
 * mindestens einen gibt.
 *
 * Je Art eine Zeile mit Name und Erklaerung (Owner 26.12.2026) statt Plaketten mit Tooltip: Der Name
 * allein sagt niemandem, was er bekommt, und den Tooltip gibt es auf dem Telefon nicht.
 */

import { LayoutList } from 'lucide-react'
import { useTranslation } from '@ks/i18n/react'
import type { AntwortArt } from '@ks/contracts'
import { cn } from '@ks/util'
import { Abschnitt } from './abschnitt'

/** Gewaehlte Art und der Weg, sie zu aendern (wirksam beim Speichern des Dialogs). */
export interface AntwortArtWahl {
  /** Name des Regelsatzes; `null` = „Zusammenfassung" (ohne Regelsatz). */
  wert: string | null
  /** Die Regelsaetze mit Bezeichnung; die Uebersicht kommt immer dazu. */
  arten: readonly AntwortArt[]
  onWahl: (name: string | null) => void
}

export function AntwortArtAbschnitt({ wert, arten, onWahl }: AntwortArtWahl) {
  const { t } = useTranslation()
  // Die Zusammenfassung (Standard-Antwort, ohne Regelsatz) steht immer zuerst.
  const zeilen: Array<{ name: string | null; label: string; description?: string }> = [
    { name: null, label: t('chat.perspectivePage.answerKindOverview'), description: t('chat.perspectivePage.answerKindOverviewTooltip') },
    ...arten,
  ]
  return (
    <Abschnitt symbol={LayoutList} titel={t('chat.perspectivePage.answerKindSectionTitle')} hilfe={t('chat.perspectivePage.answerKindSectionHelp')}>
      <div className="space-y-1.5" data-perspektive-antwortart>
        {zeilen.map((z) => {
          const an = z.name === wert
          return (
            <button
              key={z.name ?? ''}
              type="button"
              aria-pressed={an}
              onClick={() => onWahl(z.name)}
              className={cn(
                'flex min-h-11 w-full items-start gap-2.5 rounded-md border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                an ? 'border-primary bg-primary/5' : 'hover:bg-muted/50',
              )}
            >
              <span aria-hidden="true" className={cn('mt-0.5 h-4 w-4 shrink-0 rounded-full', an ? 'border-[5px] border-primary' : 'border border-muted-foreground/50')} />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{z.label}</span>
                {z.description && <span className="block text-xs leading-snug text-muted-foreground">{z.description}</span>}
              </span>
            </button>
          )
        })}
      </div>
    </Abschnitt>
  )
}
