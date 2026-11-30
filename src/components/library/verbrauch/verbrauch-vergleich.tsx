'use client'

/**
 * Zwei waagrechte Balken: Aufbauen gegen die Fragen des laufenden Monats.
 * Nur wenn beide Betraege bekannt sind — sonst gibt es keinen Vergleich.
 */

import { useTranslation } from '@ks/i18n/react'
import { balkenBreiten } from '@/lib/verbrauch/oeffentlich-format'

export interface VergleichPosten {
  label: string
  /** Fertig formatierter Betrag, z. B. „mindestens 12 €". */
  betrag: string
  eur: number
}

export function VerbrauchVergleich({ aufbauen, fragen }: { aufbauen: VergleichPosten; fragen: VergleichPosten }) {
  const { t } = useTranslation()
  const breiten = balkenBreiten(aufbauen.eur, fragen.eur)
  if (!breiten) return null
  const zeile = (p: VergleichPosten, breite: number, farbe: string) => (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-neutral-600">{p.label}</span>
        <span className="whitespace-nowrap font-medium tabular-nums">{p.betrag}</span>
      </div>
      <div className="mt-1 h-3 w-full rounded-full bg-neutral-100" aria-hidden="true">
        <div className={`h-3 rounded-full ${farbe}`} style={{ width: `${breite}%` }} />
      </div>
    </div>
  )
  return (
    <section className="mt-6 rounded-xl border border-neutral-200 bg-white p-5" data-verbrauch-vergleich>
      <h2 className="text-sm font-semibold">{t('verbrauch.vergleichTitel')}</h2>
      <div className="mt-4 space-y-4">
        {zeile(aufbauen, breiten[0], 'bg-neutral-800')}
        {zeile(fragen, breiten[1], 'bg-sky-600')}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-neutral-500">{t('verbrauch.vergleichHinweis')}</p>
    </section>
  )
}
