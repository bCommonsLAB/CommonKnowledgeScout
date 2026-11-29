'use client'

/**
 * Die Botschaft der Teppich-Animation als Baustein (aus `website-teppich.tsx` herausgeloest,
 * 24.11.2026, Dateigrenze): Titel und wachsende Liste der Schritte. Am Rechner frei ueber der
 * Wolke, auf dem Telefon fest am unteren Bildschirmrand (R3).
 *
 * Owner 29.11.2026: auch auf dem Telefon KEIN Blatt mehr — kein Rahmen, kein Hintergrund, kein
 * Schatten. Das weisse Blatt deckte die halbe Wolke zu; der Text laeuft jetzt in schwarzer Schrift
 * ueber der Grafik.
 * Damit er ueber den Punkten lesbar bleibt, traegt er einen weichen Hof in der Farbe der Flaeche.
 */

import * as React from 'react'
import type { TeppichBotschaft } from './use-teppich-botschaft'

/** Neue Zeilen der Botschaft gleiten weich herein. */
const EIN = '@keyframes ks-teppich-ein{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}'

/**
 * Hof um die Schrift in der Farbe der Flaeche der Sektion. Hat die Flaeche keine einfache Farbe
 * (Verlauf, Bild, durchsichtig), gibt es keinen Hof — der Text steht dann ohne ihn ueber der Wolke.
 */
function useHof(el: React.RefObject<HTMLElement | null>, an: boolean): string | undefined {
  const [hof, setHof] = React.useState<string>()
  React.useLayoutEffect(() => {
    const flaeche = an ? el.current?.closest('[data-website-story]') : null
    if (!flaeche) { setHof(undefined); return }
    const farbe = getComputedStyle(flaeche).backgroundColor
    const durchsichtig = farbe === '' || farbe === 'transparent' || /,\s*0\)$/.test(farbe)
    setHof(durchsichtig ? undefined : `0 0 2px ${farbe}, 0 0 6px ${farbe}, 0 0 12px ${farbe}`)
  }, [el, an])
  return hof
}

export function TeppichBotschaftBlatt({ botschaft, schmal, links }: { botschaft: TeppichBotschaft; schmal: boolean; links: number }): React.ReactElement {
  const huelle = React.useRef<HTMLDivElement>(null)
  const hof = useHof(huelle, schmal)
  return (
    <div
      ref={huelle}
      className={schmal
        ? `pointer-events-none fixed inset-x-0 bottom-0 z-30 px-5 text-neutral-900 ${botschaft.mitFuss ? 'pb-[calc(max(0.5rem,env(safe-area-inset-bottom))+2.5rem)]' : 'pb-[max(1rem,env(safe-area-inset-bottom))]'}`
        : 'pointer-events-none absolute top-10 max-w-xs'}
      style={schmal ? { textShadow: hof } : { left: links }}
      aria-live="polite"
      data-teppich-botschaft={schmal ? 'blatt' : 'frei'}
    >
      <style>{EIN}</style>
      <p className="text-sm font-semibold">{botschaft.titel}</p>
      <ol className={schmal ? 'mt-1 space-y-0.5 text-sm' : 'mt-2 space-y-1 text-sm'}>
        {botschaft.schritte.map((schritt, k, alle) => (
          <li key={k} className={k === alle.length - 1 ? 'transition-opacity duration-500' : `${schmal ? 'opacity-70' : 'opacity-50'} transition-opacity duration-500`} style={{ animation: 'ks-teppich-ein 600ms ease backwards' }}>
            {schritt}
          </li>
        ))}
      </ol>
    </div>
  )
}
