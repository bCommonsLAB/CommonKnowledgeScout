'use client'

/**
 * Welle BR4: Zustand und Aufrufe der Knoepfe „Seite pruefen“ / „Seite
 * veroeffentlichen“ fuer EINE Website-Seite. Die Routen pruefen das Recht bei
 * jedem Aufruf selbst; `darf` blendet die Knoepfe nur aus.
 */

import * as React from 'react'
import type { SeitenPruefung } from '@/lib/website-seite/seite-pruefen'
import type { VeroeffentlichenErgebnis } from '@/lib/website-seite/seite-veroeffentlichen'

export type SeiteStand =
  | { art: 'leer' }
  | { art: 'laeuft'; was: 'pruefen' | 'veroeffentlichen' }
  | { art: 'fehler'; fehler: string }
  | { art: 'geprueft'; pruefung: SeitenPruefung }
  | { art: 'ergebnis'; ergebnis: VeroeffentlichenErgebnis }

const basis = (libraryId: string) => `/api/library/${encodeURIComponent(libraryId)}/website-seite`

/** Antwort lesen; Fehlertext der Route laut weiterreichen (kein stiller Rueckfall). */
async function lesen<T>(res: Response, erlaubt: number[] = []): Promise<T> {
  const json = (await res.json().catch(() => ({}))) as T & { error?: unknown }
  if (!res.ok && !erlaubt.includes(res.status)) {
    throw new Error(typeof json.error === 'string' ? json.error : `HTTP ${res.status}`)
  }
  return json
}

export function useWebsiteSeite(libraryId: string, sourceId: string) {
  const [darf, setDarf] = React.useState(false)
  const [stand, setStand] = React.useState<SeiteStand>({ art: 'leer' })

  React.useEffect(() => {
    let abgebrochen = false
    setDarf(false)
    setStand({ art: 'leer' })
    fetch(`${basis(libraryId)}/rechte`, { cache: 'no-store' })
      .then((res) => lesen<{ darf?: unknown }>(res))
      .then((j) => { if (!abgebrochen) setDarf(j.darf === true) })
      .catch((e: unknown) => {
        // Ohne Antwort bleiben die Knoepfe aus; der Grund steht in der Konsole, nicht still.
        console.error('[website-seite] Rechte nicht lesbar', e)
      })
    return () => { abgebrochen = true }
  }, [libraryId, sourceId])

  const aufrufen = React.useCallback(async (was: 'pruefen' | 'veroeffentlichen', body: Record<string, unknown> = {}) => {
    setStand({ art: 'laeuft', was })
    try {
      const res = await fetch(`${basis(libraryId)}/${was}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sourceId, ...body }),
      })
      if (was === 'pruefen') setStand({ art: 'geprueft', pruefung: await lesen<SeitenPruefung>(res) })
      else setStand({ art: 'ergebnis', ergebnis: await lesen<VeroeffentlichenErgebnis>(res, [422]) })
    } catch (e) {
      setStand({ art: 'fehler', fehler: e instanceof Error ? e.message : String(e) })
    }
  }, [libraryId, sourceId])

  return {
    darf, stand,
    pruefen: () => aufrufen('pruefen'),
    veroeffentlichen: (trotzWarnungen: boolean) => aufrufen('veroeffentlichen', { trotzWarnungen }),
  }
}
