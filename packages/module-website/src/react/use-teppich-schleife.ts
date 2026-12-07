'use client'

/**
 * Zeichenschleife des Teppichs (aus `website-teppich.tsx` herausgeloest, 07.12.2026, Welle L3).
 *
 * Die Schleife laeuft nur bei Sicht. Sie fragt je Bildwechsel den Ruhe-Takt, ob ein Bild faellig
 * ist (`teppich-ruhe-takt.ts`): in Bewegung jedes Mal, in Ruhe nur wenige Male je Sekunde, ohne
 * erlaubte Bewegung gar nicht — bis sich etwas aendert.
 */

import * as React from 'react'
import type { TeppichSzene } from './teppich-szene'
import { TeppichRuheTakt } from './teppich-ruhe-takt'

export function useTeppichSchleife(szene: TeppichSzene, sichtbar: boolean, bewegung: boolean): void {
  const erlaubt = React.useRef(bewegung)
  erlaubt.current = bewegung

  React.useEffect(() => {
    if (!sichtbar) return
    const takt = new TeppichRuheTakt()
    let bild = 0
    let vorher = 0
    const schritt = (zeit: number) => {
      const dt = vorher ? Math.min(0.05, (zeit - vorher) / 1000) : 0
      vorher = zeit
      takt.bildwechsel(zeit)
      if (document.visibilityState === 'visible') {
        const s = szene.sicht
        const marke = `${szene.stempel}|${s.z}|${s.x}|${s.y}`
        if (takt.faellig(zeit, { lebhaft: szene.lebhaft(zeit), bewegung: erlaubt.current, marke })) {
          const start = performance.now()
          szene.bild(zeit, dt)
          takt.gezeichnet(zeit, performance.now() - start, marke)
        }
      }
      bild = requestAnimationFrame(schritt)
    }
    bild = requestAnimationFrame(schritt)
    return () => cancelAnimationFrame(bild)
  }, [szene, sichtbar])
}
