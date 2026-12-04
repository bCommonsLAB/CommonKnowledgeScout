'use client'

/**
 * Ladeanzeige der Sektion `layout=topics` (Owner 04.12.2026): Die
 * Themenuebersicht kommt meist aus dem Antwort-Cache, wird fuer eine neue
 * Kombination aus Sprache, Modell und Stil aber frisch berechnet — das dauert
 * eine Minute und laenger. Eine Textzeile allein sah wie Stillstand aus.
 *
 * Deshalb: eine kleine, sich drehende Punktwolke (Anklang an die Wolke der
 * Dokumente) und darunter, was der Server gerade tut — dieselben Zeilen in
 * einfachen Worten wie im Story-Modus (`verarbeitungInWorten`), hier nur die
 * juengste. Farben ueber `currentColor` und `--site-accent`.
 */

import type { ChatProcessingStep } from '@ks/contracts'
import { useTranslation } from '@ks/i18n/react'
import { verarbeitungInWorten } from '@ks/module-story/react'

/** Punkte der Wolke im Kasten 48×48: Ort, Radius, Deckkraft. Fest, damit die Wolke nicht flackert. */
const PUNKTE: ReadonlyArray<readonly [number, number, number, number]> = [
  [24, 6, 2.6, 1], [37, 11, 1.8, 0.55], [42, 24, 2.2, 0.85], [36, 37, 1.6, 0.45], [24, 42, 2.4, 0.7],
  [11, 37, 1.8, 0.5], [6, 24, 2.0, 0.6], [12, 11, 1.5, 0.4], [24, 24, 3.0, 0.9], [30, 18, 1.4, 0.5],
  [18, 30, 1.6, 0.65], [31, 30, 1.2, 0.35], [17, 17, 1.3, 0.45],
]

export interface WebsiteThemenLadenProps {
  /** Schritte des laufenden Abrufs; leer, solange der Server noch nichts gemeldet hat. */
  schritte: ChatProcessingStep[]
}

export function WebsiteThemenLaden({ schritte }: WebsiteThemenLadenProps) {
  const { t } = useTranslation()
  const zeilen = verarbeitungInWorten(schritte, t)
  const jetzt = zeilen.length > 0 ? zeilen[zeilen.length - 1].text : null
  return (
    <div className="mt-6 flex items-center gap-4" role="status" aria-live="polite" data-themen-laden>
      <svg
        viewBox="0 0 48 48"
        className="h-10 w-10 shrink-0 animate-spin motion-reduce:animate-none"
        style={{ animationDuration: '6s', color: 'var(--site-accent-strong, currentColor)' }}
        aria-hidden="true"
        data-themen-wolke
      >
        {PUNKTE.map(([cx, cy, r, deckkraft], i) => (
          <circle key={i} cx={cx} cy={cy} r={r} fill="currentColor" opacity={deckkraft} />
        ))}
      </svg>
      <div className="min-w-0 text-sm">
        <p className="font-medium">{t('website.story.themenLaden')}</p>
        {jetzt && <p className="mt-0.5 opacity-70" data-themen-schritt>{jetzt}</p>}
      </div>
    </div>
  )
}
