'use client'

/**
 * Bedienteile der Graph-Ansicht (Owner 24.11.2026: „wie eine fliegende Seite, die man wieder
 * schliessen kann"): die Kopfzeile mit Schliessen-Knopf und Zoom, und die Karte zum gewaehlten
 * Dokument. Die Ansicht selbst — Leinwand, Zoom, Verschieben — liegt in `website-teppich.tsx`.
 */

import * as React from 'react'
import { Clock, Minus, Plus, Waypoints, X } from 'lucide-react'
import { useTranslation } from '@ks/i18n/react'
import { SICHT_EINHEIT, type TeppichAnsicht, type TeppichPunkt } from '..'
import type { TeppichSzene } from './teppich-szene'

const KNOPF = 'flex h-11 w-11 items-center justify-center rounded-full border border-current/20 bg-white/70 text-neutral-900 hover:bg-white'

/**
 * Anordnung der Graph-Ansicht (Owner 28.11.2026): nach Aehnlichkeit oder nach der Zeit. Jedes
 * Oeffnen beginnt bei der Aehnlichkeit; ein Wechsel zeigt wieder die ganze Anordnung.
 */
export function useGraphAnsicht(offen: boolean, szene: TeppichSzene): [TeppichAnsicht, (a: TeppichAnsicht) => void] {
  const [ansicht, setAnsicht] = React.useState<TeppichAnsicht>('aehnlich')
  React.useEffect(() => { if (!offen) setAnsicht('aehnlich') }, [offen])
  const waehle = React.useCallback((a: TeppichAnsicht) => { szene.sicht = SICHT_EINHEIT; setAnsicht(a) }, [szene])
  return [ansicht, waehle]
}

const WAHL = 'flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium'

interface TeppichGraphKopfProps {
  onZu: () => void
  onZoom: (faktor: number) => void
  ansicht: TeppichAnsicht
  onAnsicht: (a: TeppichAnsicht) => void
}

export function TeppichGraphKopf({ onZu, onZoom, ansicht, onAnsicht }: TeppichGraphKopfProps): React.ReactElement {
  const { t } = useTranslation()
  const zeit = ansicht === 'zeit'
  // Schmal nur das Symbol, der Text steht im Tooltip — die Knopfzeile bricht nie um.
  const wahl = (a: TeppichAnsicht, text: string, symbol: React.ReactNode) => (
    <button type="button" className={`${WAHL} ${ansicht === a ? 'bg-neutral-900 text-white' : 'text-neutral-900 hover:bg-white'}`} onClick={() => onAnsicht(a)} aria-pressed={ansicht === a} aria-label={text} title={text} data-teppich-graph-ansicht={a}>
      {symbol}<span className="hidden md:inline">{text}</span>
    </button>
  )
  return (
    <div className="flex shrink-0 items-center gap-2 px-3 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6" data-teppich-graph-kopf>
      <div className="min-w-0 flex-1">
        <p className="truncate text-base font-semibold">{t(zeit ? 'website.story.graphTitelZeit' : 'website.story.graphTitel')}</p>
        <p className="truncate text-xs opacity-70">{t(zeit ? 'website.story.graphHinweisZeit' : 'website.story.graphHinweis')}</p>
      </div>
      <div className="flex shrink-0 items-center rounded-full border border-current/20 bg-white/70 p-0.5" role="group" aria-label={t('website.story.graphAnsicht')}>
        {wahl('aehnlich', t('website.story.graphAnsichtAehnlich'), <Waypoints className="h-4 w-4" aria-hidden="true" />)}
        {wahl('zeit', t('website.story.graphAnsichtZeit'), <Clock className="h-4 w-4" aria-hidden="true" />)}
      </div>
      <button type="button" className={KNOPF} onClick={() => onZoom(1 / 1.5)} aria-label={t('website.story.graphKleiner')} title={t('website.story.graphKleiner')}><Minus className="h-4 w-4" aria-hidden="true" /></button>
      <button type="button" className={KNOPF} onClick={() => onZoom(1.5)} aria-label={t('website.story.graphGroesser')} title={t('website.story.graphGroesser')}><Plus className="h-4 w-4" aria-hidden="true" /></button>
      <button type="button" className={KNOPF} onClick={onZu} aria-label={t('website.story.graphZu')} title={t('website.story.graphZu')} data-teppich-graph-zu><X className="h-5 w-5" aria-hidden="true" /></button>
    </div>
  )
}

/** Das gewaehlte Dokument: Titel, Jahr, Zahl der Nachbarn — und der Weg zum Dokument. */
export function TeppichGraphKarte({ punkt, onOeffnen, onZu }: { punkt: TeppichPunkt; onOeffnen: () => void; onZu: () => void }): React.ReactElement {
  const { t } = useTranslation()
  return (
    <div className="absolute inset-x-3 bottom-3 z-20 rounded-2xl border border-black/10 bg-white p-4 text-neutral-900 shadow-lg sm:left-auto sm:right-6 sm:w-96 mb-[env(safe-area-inset-bottom)]" data-teppich-graph-karte>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold leading-snug">{punkt.titel}</p>
          <p className="mt-1 text-xs text-neutral-500">
            {punkt.jahr !== null && <span>{punkt.jahr} · </span>}
            {t('website.story.graphNachbarn', { count: punkt.nachbarn.length })}
          </p>
        </div>
        <button type="button" onClick={onZu} aria-label={t('website.story.graphAbwaehlen')} className="-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100"><X className="h-4 w-4" aria-hidden="true" /></button>
      </div>
      <button type="button" onClick={onOeffnen} className="mt-3 flex h-11 w-full items-center justify-center rounded-full bg-neutral-900 px-5 text-sm font-semibold text-white" data-teppich-graph-oeffnen>
        {t('website.story.graphOeffnen')}
      </button>
    </div>
  )
}
