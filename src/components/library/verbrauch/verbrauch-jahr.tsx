'use client'

/**
 * Kasten „Ein Jahr im Vergleich" (Welle K6, Figma C): Aufbauen einmalig, Fragen
 * und Aufbewahren ueber zwoelf Monate. Balken gibt es nur, wenn alle drei
 * Teile fuer ihren Zeitraum bekannt sind. Sonst steht da, was bekannt ist und
 * was fehlt — ein einzelner Monat wird nie auf zwoelf hochgerechnet.
 */

import { useTranslation } from '@ks/i18n/react'
import { monatsName } from '@/lib/verbrauch/format'
import type { AufbewahrenAntwort } from '@/lib/verbrauch/oeffentlich-aufbewahren'
import { JAHR_MONATE } from '@/lib/verbrauch/oeffentlich-aufbewahren'
import type { KostenAnzeige } from '@/lib/verbrauch/oeffentlich-format'
import { balkenBreitenListe, jahrVergleich } from '@/lib/verbrauch/oeffentlich-jahr'
import { kostenText } from './verbrauch-texte'

const FARBEN = ['bg-neutral-800', 'bg-sky-600', 'bg-emerald-600']

interface Posten {
  label: string
  anzeige: KostenAnzeige
}

export function VerbrauchJahr({ aufbauen, jahr }: { aufbauen: KostenAnzeige; jahr: AufbewahrenAntwort['jahr'] }) {
  const { t, locale } = useTranslation()
  const v = jahrVergleich(aufbauen, jahr)
  const posten: Posten[] = []
  if (v.aufbauen) posten.push({ label: t('verbrauch.jahrAufbauen'), anzeige: v.aufbauen })
  if (v.fragen) posten.push({ label: t('verbrauch.jahrFragen'), anzeige: v.fragen })
  if (v.aufbewahren) {
    posten.push({
      label: v.aufbewahren.monate === JAHR_MONATE ? t('verbrauch.jahrAufbewahren') : t('verbrauch.jahrAufbewahrenTeil', { monate: v.aufbewahren.monate }),
      anzeige: v.aufbewahren.anzeige,
    })
  }
  const breiten = v.vollstaendig ? balkenBreitenListe(posten.map((p) => p.anzeige.eur)) : null
  const fehlt: string[] = []
  if (!v.aufbauen) fehlt.push(t('verbrauch.jahrFehltAufbauen'))
  if (!v.fragen) fehlt.push(t('verbrauch.jahrFehltFragen'))
  if (!v.aufbewahren) fehlt.push(t('verbrauch.jahrFehltAufbewahrenGanz'))
  else if (v.aufbewahren.monate < JAHR_MONATE) fehlt.push(t('verbrauch.jahrFehltAufbewahren', { monate: v.aufbewahren.monate }))

  return (
    <section className="mt-6 rounded-xl border border-neutral-200 bg-white p-5" data-verbrauch-jahr={v.vollstaendig ? 'vollstaendig' : 'unvollstaendig'}>
      <h2 className="text-sm font-semibold">{t('verbrauch.jahrTitel')}</h2>
      {posten.length > 0 && (
        <div className="mt-4 space-y-4">
          {posten.map((p, i) => (
            <div key={p.label}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-neutral-600">{p.label}</span>
                <span className="whitespace-nowrap font-medium tabular-nums">{kostenText(p.anzeige, t, locale)}</span>
              </div>
              {breiten && (
                <div className="mt-1 h-3 w-full rounded-full bg-neutral-100" aria-hidden="true">
                  <div className={`h-3 rounded-full ${FARBEN[i % FARBEN.length]}`} style={{ width: `${breiten[i]}%` }} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {fehlt.length > 0 && (
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900" data-verbrauch-jahr-fehlt>
          <p className="font-medium">{t('verbrauch.jahrUnvollstaendig')}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {fehlt.map((zeile) => <li key={zeile}>{zeile}</li>)}
          </ul>
        </div>
      )}
      <p className="mt-4 text-xs leading-relaxed text-neutral-500">
        {t('verbrauch.jahrHinweis', { von: monatsName(jahr.von, locale), bis: monatsName(jahr.bis, locale) })}
      </p>
    </section>
  )
}
