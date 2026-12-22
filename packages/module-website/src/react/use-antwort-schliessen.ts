'use client'

/**
 * Antwort auf der Startseite schliessen (Owner 22.12.2026): Das X neben „Antwort auf …"
 * blendet das sichtbare Paar aus, die Sektion steht wieder am Anfang. Nichts wird
 * geloescht — die Frage bleibt in der Sitzung und im Story-Modus.
 *
 * Gemerkt wird die Kennung des geschlossenen Paars je Library in `sessionStorage`:
 * Der Verlauf der Sitzung laedt nach dem Neuladen wieder, die Antwort soll zu bleiben.
 * Eine neue Frage hat eine andere Kennung und ist damit sichtbar.
 */

import { useCallback, useEffect, useState } from 'react'

interface PaarFrage {
  frage: { id: string; queryId?: string }
}

/** Die gespeicherte Kennung der Frage, vor dem Speichern die lokale. */
export function paarKennung(paar: PaarFrage): string {
  return paar.frage.queryId ?? paar.frage.id
}

export function useAntwortSchliessen(libraryId: string): { geschlossen: string | null; schliessen: (paar: PaarFrage) => void } {
  const schluessel = `website-story-geschlossen:${libraryId}`
  const [geschlossen, setGeschlossen] = useState<string | null>(null)
  useEffect(() => {
    try {
      setGeschlossen(window.sessionStorage.getItem(schluessel))
    } catch (e) {
      // Gesperrter Speicher (Embed im Rahmen): Schliessen gilt dann bis zum Neuladen.
      console.warn('[useAntwortSchliessen] sessionStorage nicht lesbar', e)
    }
  }, [schluessel])
  const schliessen = useCallback((paar: PaarFrage) => {
    const kennung = paarKennung(paar)
    setGeschlossen(kennung)
    try {
      window.sessionStorage.setItem(schluessel, kennung)
    } catch (e) {
      console.warn('[useAntwortSchliessen] sessionStorage nicht schreibbar', e)
    }
  }, [schluessel])
  return { geschlossen, schliessen }
}
