/**
 * Bild auf einer Karte der Weiche (Figma-Konzept „Art der Antwort", Bild 1), ab `sm`: die
 * Quellen treffen sich oben und stehen mit ihren Standpunkten nebeneinander — oder jedes
 * Dokument steht mit seiner Erklaerung da.
 *
 * Ein Regelsatz ist freier Text; was er erzeugt, laesst sich nicht erraten. Ein Bild gibt es nur
 * fuer Namen mit fester Bedeutung: ohne Regelsatz die „Standpunkte", `einladung` = ein Absatz je
 * Eintrag. Jeder andere Name hat keines.
 */

import * as React from 'react'

type BildArt = 'standpunkte' | 'eintraege'

const BILD_JE_REGELSATZ: ReadonlyMap<string | null, BildArt> = new Map<string | null, BildArt>([[null, 'standpunkte'], ['einladung', 'eintraege']])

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
        {art === 'standpunkte' ? (
          <>
            {/* Oben das Gemeinsame, darunter drei Standpunkte nebeneinander. */}
            {zeile(24, 4, 168, AKZENT)}
            {[1, 75, 149].map((x, i) => (
              <React.Fragment key={x}>
                <path d={`M${x + 33} 13v8`} stroke={AKZENT} strokeWidth={2} strokeLinecap="round" />
                {blatt(x, 26, 66, 64)}
                {zeile(x + 9, 36, [40, 30, 46][i], AKZENT)}
                {[48, 60, 72].map((y, j) => zeile(x + 9, y, [[48, 42, 30], [44, 48, 38], [36, 48, 24]][i][j], GRAU))}
              </React.Fragment>
            ))}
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
