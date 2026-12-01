'use client'

/**
 * Abschnitt „Art der Antwort" im Dialog „Antworten anpassen" (Owner 01.12.2026): Der Besucher
 * waehlt, ob die Antwort nach einem benannten Regelsatz der Library aufgebaut wird (z. B. als
 * Einladung je Eintrag) oder als „Zusammenfassung" — die Standard-Antwort ohne Regelsatz,
 * die ueberall gleich heisst. Zur Wahl stehen nur Regelsaetze MIT Bezeichnung
 * (`antwortArtenAus` in `@ks/contracts`); der Gastgeber reicht den Abschnitt nur herein, wenn es
 * mindestens einen gibt. Muster: `antwort-laenge-abschnitt.tsx`.
 */

import { LayoutList } from 'lucide-react'
import { useTranslation } from '@ks/i18n/react'
import type { AntwortArt } from '@ks/contracts'
import { Abschnitt, PlakettenWahl } from './abschnitt'

/** Gewaehlte Art und der Weg, sie zu aendern (wirksam beim Speichern des Dialogs). */
export interface AntwortArtWahl {
  /** Name des Regelsatzes; `null` = „Zusammenfassung" (ohne Regelsatz). */
  wert: string | null
  /** Die Regelsaetze mit Bezeichnung; die Uebersicht kommt immer dazu. */
  arten: readonly AntwortArt[]
  onWahl: (name: string | null) => void
}

/** Schluessel der Zusammenfassung (Standard-Antwort, steht zuerst) in der Plaketten-Wahl; als Regelsatz-Name nicht zulaessig (leer). */
const UEBERSICHT = ''

export function AntwortArtAbschnitt({ wert, arten, onWahl }: AntwortArtWahl) {
  const { t } = useTranslation()
  const nachName = new Map(arten.map((a) => [a.name, a]))
  const uebersicht = t('chat.perspectivePage.answerKindOverview')
  return (
    <Abschnitt symbol={LayoutList} titel={t('chat.perspectivePage.answerKindSectionTitle')} hilfe={t('chat.perspectivePage.answerKindSectionHelp')}>
      <div data-perspektive-antwortart>
        <PlakettenWahl
          werte={[UEBERSICHT, ...arten.map((a) => a.name)]}
          label={(v) => nachName.get(v)?.label ?? uebersicht}
          tooltip={(v) => (v === UEBERSICHT ? t('chat.perspectivePage.answerKindOverviewTooltip') : nachName.get(v)?.description ?? nachName.get(v)?.label ?? v)}
          gewaehlt={(v) => v === (wert ?? UEBERSICHT)}
          onWahl={(v) => onWahl(v === UEBERSICHT ? null : v)}
        />
      </div>
    </Abschnitt>
  )
}
