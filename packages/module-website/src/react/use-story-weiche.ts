'use client'

/**
 * Weiche vor der ersten Antwort (Owner 25.12.2026): Namen wie „Zusammenfassung" oder „Dokumente"
 * versteht niemand, bevor er das Ergebnis kennt. Wer in dieser Sitzung die erste Frage stellt und
 * noch keine Art der Antwort gewaehlt hat, waehlt sie jetzt — erst dann geht die Frage hinaus.
 *
 * Gibt es nichts zu waehlen (kein Regelsatz mit Bezeichnung), schon eine Frage in der Sitzung oder
 * schon eine Wahl, geht die Frage sofort hinaus. Gesendet wird, was beim Waehlen in der Box steht:
 * Sie bleibt editierbar. Eine geleerte Box schliesst die Weiche.
 */

import { useCallback, useEffect, useState } from 'react'
import { useStoryFragebox } from './use-story-fragebox'
import type { AntwortArtStand } from './use-antwort-art'
import type { WebsiteStoryStand } from './use-website-story'

export function useStoryWeiche(s: WebsiteStoryStand, art: AntwortArtStand) {
  const box = useStoryFragebox(s)
  const { text, setText, senden: stellen } = box
  const [wartet, setWartet] = useState(false)
  const noetig = art.reiter !== null && !art.gewaehlt && s.paare.length === 0

  const senden = useCallback((frage: string) => {
    if (!noetig) return stellen(frage)
    if (!frage.trim() || s.k.laeuft) return
    setText(frage.trim())
    setWartet(true)
  }, [noetig, stellen, setText, s.k.laeuft])

  const tippen = useCallback((neu: string) => {
    setText(neu)
    if (!neu.trim()) setWartet(false)
  }, [setText])

  // Gewaehlt (Karte oder Dialog „Antworten anpassen"): Erst dieser Render kennt den Regelsatz, mit
  // dem gefragt wird — darum hier und nicht im Klick.
  useEffect(() => {
    if (!wartet || noetig) return
    setWartet(false)
    stellen(text)
  }, [wartet, noetig, stellen, text])

  return { ...box, setText: tippen, senden, offen: wartet && noetig }
}
