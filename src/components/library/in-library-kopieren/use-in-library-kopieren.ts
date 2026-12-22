'use client'

/**
 * Welle BR7: Zustand der Aktion „In eine andere Library kopieren …“.
 * Laedt die Ziele (nur Libraries mit Stufe mitgestalten), holt den Plan
 * (vorschau) und fuehrt aus — alles ueber `/api/library/[id]/in-library-kopieren`.
 * Die Rechte prueft der Server bei jedem Aufruf; `darf` ist nur Anzeige.
 */

import * as React from 'react'
import type { TransferErgebnis } from '@/lib/shadow-twin/transfer-family'
import type { KopierZiel } from '@/lib/uebergabe/uebergabe-ziele'

export type KopierStand =
  | { art: 'bereit' }
  | { art: 'laeuft'; was: 'plan' | 'kopieren' }
  | { art: 'plan'; ergebnis: TransferErgebnis }
  | { art: 'fertig'; ergebnis: TransferErgebnis }
  | { art: 'fehler'; fehler: string }

interface Fehlerantwort { error?: string }

async function lies<T>(antwort: Response): Promise<T> {
  const daten = (await antwort.json().catch(() => ({ error: `Antwort ${antwort.status} ohne Inhalt` }))) as T & Fehlerantwort
  if (!antwort.ok) throw new Error(daten.error ?? `Fehler ${antwort.status}`)
  return daten
}

export function useInLibraryKopieren(libraryId: string, sourceId: string) {
  const url = `/api/library/${encodeURIComponent(libraryId)}/in-library-kopieren`
  // null = noch nicht geladen; [] = keine Ziele (oder kein Recht hier) — dann keine Aktion.
  const [ziele, setZiele] = React.useState<KopierZiel[] | null>(null)
  const [stand, setStand] = React.useState<KopierStand>({ art: 'bereit' })

  React.useEffect(() => {
    let aktiv = true
    setZiele(null)
    fetch(url)
      .then(async (r) => (r.status === 403 ? { ziele: [] } : lies<{ ziele: KopierZiel[] }>(r)))
      .then((d) => { if (aktiv) setZiele(d.ziele) })
      .catch((e: unknown) => {
        console.error('[in-library-kopieren] Ziele nicht ladbar', e)
        if (aktiv) setZiele([])
      })
    return () => { aktiv = false }
  }, [url])

  const rufe = React.useCallback(async (nachLibraryId: string, nachOrdnerPfad: string, vorschau: boolean) => {
    setStand({ art: 'laeuft', was: vorschau ? 'plan' : 'kopieren' })
    try {
      const ergebnis = await lies<TransferErgebnis>(await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceId, nachLibraryId, nachOrdnerPfad, vorschau }),
      }))
      setStand(vorschau ? { art: 'plan', ergebnis } : { art: 'fertig', ergebnis })
    } catch (e) {
      setStand({ art: 'fehler', fehler: e instanceof Error ? e.message : String(e) })
    }
  }, [url, sourceId])

  const zuruecksetzen = React.useCallback(() => setStand({ art: 'bereit' }), [])
  return { ziele, stand, rufe, zuruecksetzen }
}
