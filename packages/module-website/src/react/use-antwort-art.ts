'use client'

/**
 * Art der Antwort in der Fragen-Sektion (Owner 01.12.2026): Zustand zur reinen Logik in
 * `../antwort-art.ts`. Der Gastgeber nennt die Regelsaetze mit Bezeichnung (`antwortArten`), die
 * Sektion `rules=<name>` (gilt nur OHNE Auswahl — mit Auswahl startet jede Sektion mit der
 * Zusammenfassung, Owner 01.12.2026); heraus kommt, was als `rules` an die Frage-Route geht,
 * was der Dialog zur Wahl stellt und die Reiter am Anfang der Antwort (`website-story-art-reiter.tsx`).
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
import { antwortArtOptionen, antwortArtVorgabe, wirksameAntwortArt } from '..'

/** Wahl des Besuchers je Library; kein Eintrag = nichts gewaehlt, `null` = Uebersicht gewaehlt. */
export const websiteAntwortArtAtom = atom<Record<string, string | null>>({})

/** Die Reiter am Anfang der Antwort: jede waehlbare Art, die geltende markiert. */
export interface AntwortArtReiter {
  optionen: ReadonlyArray<{ name: string | null; label: string; description?: string; aktiv: boolean }>
  /** Stellt die sichtbare Frage sofort in dieser Art neu. */
  onWahl: (name: string | null) => void
}

export interface AntwortArtStand {
  /** Was als `rules` an die Frage-Route geht; `undefined` = Zusammenfassung. */
  regelsatz: string | undefined
  /** Fuer den Dialog „Antworten anpassen"; fehlt ohne Regelsatz mit Bezeichnung. */
  wahl: AntwortArtWahl | undefined
  /** Fuer die Reiter am Anfang der Antwort; `null` ohne Regelsatz mit Bezeichnung. */
  reiter: AntwortArtReiter | null
  /** Hat der Besucher schon gewaehlt? Vorher fragt die Weiche (`use-story-weiche.ts`). */
  gewaehlt: boolean
  /** Art waehlen, ohne eine sichtbare Frage neu zu stellen. */
  waehlen: (name: string | null) => void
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
    const hatAuswahl = arten !== undefined && optionen.length > 0
    return {
      regelsatz: aktuell ?? undefined,
      wahl: hatAuswahl ? { wert: aktuell, arten, onWahl: waehlen } : undefined,
      reiter: hatAuswahl
        ? {
            optionen: optionen.map((o) => ({
              name: o.name,
              label: o.label ?? uebersicht,
              description: o.name === null ? t('chat.perspectivePage.answerKindOverviewTooltip') : o.description,
              aktiv: o.name === aktuell,
            })),
            // Wie das Speichern im Dialog: Wahl setzen und die sichtbare Frage neu stellen (`useNeuStellen`).
            onWahl: (name) => { waehlen(name); neuStellen((n) => n + 1) },
          }
        : null,
      gewaehlt: hatWahl,
      waehlen,
    }
  }, [t, optionen, aktuell, arten, hatWahl, waehlen, neuStellen])
}
