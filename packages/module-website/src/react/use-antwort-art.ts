'use client'

/**
 * Art der Antwort in der Fragen-Sektion (Owner 01.12.2026): Zustand zur reinen Logik in
 * `../antwort-art.ts`. Der Gastgeber nennt die Regelsaetze mit Bezeichnung (`antwortArten`), die
 * Sektion ihre Vorgabe (`rules=<name>`); heraus kommt, was als `rules` an die Frage-Route geht,
 * was der Dialog zur Wahl stellt, das Label fuer die Einstellungszeile und der Direktweg am Ende
 * der Antwort.
 *
 * Merken (Annahme, vom Owner noch nicht bestaetigt): nur fuer die laufende Sitzung der Seite — ein
 * Atom je Library, das Wechsel zwischen Seiten der Website uebersteht und mit dem Neuladen
 * vergeht. Nicht im Profil, nicht im localStorage: die Arten sind je Library verschieden.
 */

import { useCallback, useMemo } from 'react'
import { atom, useAtom, useSetAtom } from 'jotai'
import { useTranslation } from '@ks/i18n/react'
import type { AntwortArt } from '@ks/contracts'
import { storyPerspektiveGespeichertAtom, type AntwortArtWahl } from '@ks/module-story/react'
import { andereAntwortArt, antwortArtOption, antwortArtOptionen, antwortArtVorgabe, wirksameAntwortArt } from '..'

/** Wahl des Besuchers je Library; kein Eintrag = nichts gewaehlt, `null` = Uebersicht gewaehlt. */
export const websiteAntwortArtAtom = atom<Record<string, string | null>>({})

/** Der zweite Knopf am Ende der Antwort. */
export interface AndereArtKnopf {
  /** Beschriftung: die Bezeichnung der anderen Art, bei mehr als zwei Arten „Art der Antwort aendern". */
  label: string
  /** Ausgeschrieben fuer Tooltip und Vorleser. */
  titel: string
  /** `true`: stellt die Frage sofort in der anderen Art; `false`: oeffnet den Dialog. */
  direkt: boolean
  onClick: () => void
}

export interface AntwortArtStand {
  /** Was als `rules` an die Frage-Route geht; `undefined` = Uebersicht mit Belegen. */
  regelsatz: string | undefined
  /** Fuer den Dialog „Antworten anpassen"; fehlt ohne Regelsatz mit Bezeichnung. */
  wahl: AntwortArtWahl | undefined
  /** Bezeichnung der geltenden Art fuer die Einstellungszeile; `null` ohne Auswahl oder bei einer Vorgabe ohne Bezeichnung. */
  label: string | null
  /** Direktweg am Ende der Antwort; `null` ohne Auswahl. Braucht `dialogOeffnen`, wenn er in den Dialog fuehrt. */
  andere: (dialogOeffnen: (() => void) | undefined) => AndereArtKnopf | null
}

export function useAntwortArt(arten: readonly AntwortArt[] | undefined, libraryId: string, rules: string | undefined): AntwortArtStand {
  const { t } = useTranslation()
  const [wahlen, setWahlen] = useAtom(websiteAntwortArtAtom)
  const neuStellen = useSetAtom(storyPerspektiveGespeichertAtom)
  const optionen = useMemo(() => antwortArtOptionen(arten), [arten])
  const hatWahl = Object.prototype.hasOwnProperty.call(wahlen, libraryId)
  const aktuell = wirksameAntwortArt(antwortArtVorgabe(rules), hatWahl ? wahlen[libraryId] : undefined, optionen)
  const waehlen = useCallback((name: string | null) => setWahlen((alt) => ({ ...alt, [libraryId]: name })), [libraryId, setWahlen])

  return useMemo<AntwortArtStand>(() => {
    const uebersicht = t('chat.perspectivePage.answerKindOverview')
    const option = antwortArtOption(optionen, aktuell)
    const naechste = andereAntwortArt(optionen, aktuell)
    return {
      regelsatz: aktuell ?? undefined,
      wahl: arten && optionen.length > 0 ? { wert: aktuell, arten, onWahl: waehlen } : undefined,
      label: option ? option.label ?? uebersicht : null,
      andere: (dialogOeffnen) => {
        if (!naechste) return null
        if (naechste.weg === 'direkt') {
          const label = naechste.option.label ?? uebersicht
          const name = naechste.option.name
          // Wie das Speichern im Dialog: Wahl setzen und die sichtbare Frage neu stellen (`useNeuStellen`).
          return { label, titel: t('website.story.andereArt', { label }), direkt: true, onClick: () => { waehlen(name); neuStellen((n) => n + 1) } }
        }
        if (!dialogOeffnen) return null
        return { label: t('website.story.artAendern'), titel: t('website.story.artAendern'), direkt: false, onClick: dialogOeffnen }
      },
    }
  }, [t, optionen, aktuell, arten, waehlen, neuStellen])
}
