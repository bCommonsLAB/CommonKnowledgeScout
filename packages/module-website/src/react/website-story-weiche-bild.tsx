/**
 * Bild auf einer Karte der Weiche (Figma-Konzept „Art der Antwort", Bild 1), ab `sm`: viele
 * Dokumente werden ein Text — oder jedes Dokument steht mit seiner Erklaerung da.
 *
 * Ein Regelsatz ist freier Text; was er erzeugt, laesst sich nicht erraten. Ein Bild gibt es nur
 * fuer Namen mit fester Bedeutung: ohne Regelsatz die Zusammenfassung, `einladung` = ein Absatz je
 * Eintrag. Jeder andere Name hat keines.
 */

import * as React from 'react'

type BildArt = 'text' | 'eintraege'

const BILD_JE_REGELSATZ: ReadonlyMap<string | null, BildArt> = new Map<string | null, BildArt>([[null, 'text'], ['einladung', 'eintraege']])

export function weicheBildArt(regelsatz: string | null): BildArt | null {
  return BILD_JE_REGELSATZ.get(regelsatz) ?? null
}

const AKZENT = 'var(--site-accent-strong, #047857)'
const GRAU = '#d4d4d1'
const blatt = (x: number, y: number, w: number, h: number) => <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} rx={3} fill="#fff" stroke={AKZENT} strokeOpacity={0.35} />
const zeile = (x: number, y: number, w: number, farbe: string) => <rect key={`${x}-${y}`} x={x} y={y} width={w} height={5} rx={2} fill={farbe} />

export function WeicheBild({ art }: { art: BildArt }): React.ReactElement {
  return (
    <div className="mb-4 hidden justify-center rounded-lg py-5 sm:flex" style={{ backgroundColor: `color-mix(in srgb, ${AKZENT} 6%, white)` }} aria-hidden="true" data-story-weiche-bild={art}>
      <svg width="216" height="92" viewBox="0 0 216 92" fill="none">
        {art === 'text' ? (
          <>
            {[1, 25, 49, 73].map((y) => blatt(1, y, 30, 18))}
            <path d="M48 46h14M55 39l7 7-7 7" stroke={AKZENT} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            {blatt(80, 6, 135, 80)}
            {[107, 100, 111, 94, 66].map((w, i) => zeile(92, 19 + i * 12, w, i === 0 ? AKZENT : GRAU))}
          </>
        ) : (
          [1, 33, 65].map((y, i) => (
            <React.Fragment key={y}>
              {blatt(10, y, 32, 25)}
              {zeile(54, y + 5, [90, 110, 76][i], AKZENT)}
              {zeile(54, y + 15, [150, 134, 144][i], GRAU)}
            </React.Fragment>
          ))
        )}
      </svg>
    </div>
  )
}
