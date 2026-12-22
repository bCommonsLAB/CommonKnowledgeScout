'use client'

/**
 * Die Fragebox der Story-Sektion (aus `website-story-sektion.tsx` herausgeloest, 22.12.2026,
 * Dateigrenze): Text der Box, Stellen einer Frage und Schliessen der Antwort.
 */

import { useCallback, useEffect, useState } from 'react'
import type { WebsiteStoryStand } from './use-website-story'

export function useStoryFragebox(s: WebsiteStoryStand) {
  const [text, setText] = useState('')
  const senden = useCallback((frage: string) => {
    const f = frage.trim()
    if (!f || s.k.laeuft) return
    // Die Frage bleibt in der Box stehen: dort wird sie gelesen, geaendert und neu gestellt.
    setText(f)
    void s.k.frageSenden(f)
  }, [s.k])
  // Die Box zeigt die Frage zur sichtbaren Antwort — auch nach dem Wiederkommen in die Sitzung.
  const gestellt = s.sichtbar.paar?.frage.text
  useEffect(() => {
    if (gestellt) setText(gestellt)
  }, [gestellt])
  // X an der Antwort: zurueck zur Ansicht vor der Frage (leere Box, Beispielfragen offen, Teppich in Ruhe).
  const antwortSchliessen = () => {
    if (!s.sichtbar.paar) return
    s.antwortSchliessen(s.sichtbar.paar)
    setText('')
  }
  return { text, setText, gestellt, senden, antwortSchliessen }
}
