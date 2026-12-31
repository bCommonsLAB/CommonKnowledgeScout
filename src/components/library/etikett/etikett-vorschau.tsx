'use client'

/**
 * Druckvorschau des Etiketts. Hängt direkt unter `body`: So blendet der Druck
 * alles andere aus, und die Vorschau liegt über der Detailansicht (z-60; der
 * gemeinsame Dialog läge mit z-50 darunter).
 */

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Printer } from 'lucide-react'
import { Button } from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'
import { nurAufDiesemRechner } from '@/lib/etikett/etikett-adresse'
import { ETIKETT_FORMATE, druckRegeln } from '@/lib/etikett/etikett-formate'
import { Etikett, type EtikettInhalt } from './etikett'

export function EtikettVorschau({ inhalt, onSchliessen }: { inhalt: EtikettInhalt; onSchliessen: () => void }) {
  const { t } = useTranslation()
  const [format, setFormat] = useState(ETIKETT_FORMATE[0])
  // null = lädt noch; ohne Logo gibt es nichts abzuwarten.
  const [logoGeladen, setLogoGeladen] = useState<boolean | null>(inhalt.logoUrl ? null : true)
  const kasten = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const vorher = document.activeElement
    kasten.current?.focus()
    // Vor der Detailansicht abfangen: Escape schliesst nur die Vorschau.
    const taste = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      onSchliessen()
    }
    window.addEventListener('keydown', taste, true)
    return () => {
      window.removeEventListener('keydown', taste, true)
      if (vorher instanceof HTMLElement) vorher.focus()
    }
  }, [onSchliessen])

  const waehle = (id: string) => {
    const neu = ETIKETT_FORMATE.find((f) => f.id === id)
    if (!neu) {
      console.error('[etikett] Unbekanntes Format:', id)
      return
    }
    setFormat(neu)
  }

  return createPortal(
    // React reicht Klicks durch das Portal an die Detailansicht weiter; dort schloesse einer den Eintrag.
    <div data-etikett-druck className="fixed inset-0 z-[80] flex items-center justify-center overflow-auto bg-black/80 p-4" onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onSchliessen() }}>
      <style>{druckRegeln(format)}</style>
      <div ref={kasten} data-etikett-rahmen role="dialog" aria-modal="true" aria-label={t('gallery.etikett.vorschau')} tabIndex={-1} className="max-w-full rounded-lg border bg-background p-6 text-foreground outline-none">
        <div data-nur-bildschirm className="mb-4 space-y-3">
          <h2 className="text-lg font-semibold">{t('gallery.etikett.vorschau')}</h2>
          <label className="flex flex-wrap items-center gap-2 text-sm">
            {t('gallery.etikett.groesse')}
            <select value={format.id} onChange={(e) => waehle(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
              {ETIKETT_FORMATE.map((f) => (
                <option key={f.id} value={f.id}>{f.papier ? t('gallery.etikett.normalesPapier', { papier: f.papier }) : `${f.breite} × ${f.hoehe} mm`}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="overflow-auto print:overflow-visible"><Etikett inhalt={logoGeladen === false ? { ...inhalt, logoUrl: undefined } : inhalt} format={format} onLogo={setLogoGeladen} /></div>
        <div data-nur-bildschirm className="mt-4 space-y-3">
          <p className="max-w-sm break-all text-xs text-muted-foreground">{inhalt.adresse}</p>
          {nurAufDiesemRechner(inhalt.adresse) ? <p role="alert" className="max-w-sm text-sm font-medium">{t('gallery.etikett.nurHier')}</p> : null}
          {logoGeladen === false ? <p role="alert" className="max-w-sm text-sm font-medium">{t('gallery.etikett.logoFehlt')}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onSchliessen}>{t('gallery.etikett.schliessen')}</Button>
            <Button type="button" disabled={logoGeladen === null} onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />{t('gallery.etikett.drucken')}</Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
