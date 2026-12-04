'use client'

/**
 * Verbrauchsseite einer Library (Welle K7, Figma „C – Öffentliche Sicht"):
 * was dieses Archiv kostet — Aufbauen, Fragen, Aufbewahren. Oeffentlich, nur
 * Zahlen. Diese Datei ist die Schale: Kopf und Umschalter der drei Reiter;
 * jeder Reiter laedt seine Daten selbst.
 *
 * Adresse: `ansicht=ueberblick|fragen|aufbauen`. Aeltere Links ohne `ansicht`,
 * aber mit `sicht` oder `monat`, oeffnen weiter die Fragen.
 *
 * Zwei Einstiege (`quelle`): die oeffentliche Seite `/explore/<slug>/verbrauch`
 * und, fuer angemeldete Mitglieder, `/library/verbrauch` mit der aktiven
 * Library — auch wenn sie nicht oeffentlich ist. Der Zurueck-Link fuehrt
 * jeweils dorthin, woher man kommt: Galerie bzw. Archiv.
 */

import Link from 'next/link'
import { parseAsString, parseAsStringLiteral, useQueryState } from 'nuqs'
import { ArrowLeft } from 'lucide-react'
import { useTranslation } from '@ks/i18n/react'
import { reiterWaehlen, VERBRAUCH_REITER, type VerbrauchReiter } from '@/lib/verbrauch/oeffentlich-format'
import { useVerbrauchLibrary, type VerbrauchQuelle } from './use-verbrauch'
import { VerbrauchAufbauen } from './verbrauch-aufbauen'
import { VerbrauchFragen } from './verbrauch-fragen'
import { VerbrauchUeberblick } from './verbrauch-ueberblick'

const REITER_TEXT: Record<VerbrauchReiter, string> = {
  ueberblick: 'verbrauch.reiterUeberblick',
  fragen: 'verbrauch.reiterFragen',
  aufbauen: 'verbrauch.reiterAufbauen',
}

export function VerbrauchAnsicht({ quelle }: { quelle: VerbrauchQuelle }) {
  const { t } = useTranslation()
  const [ansicht, setAnsicht] = useQueryState('ansicht', parseAsStringLiteral(VERBRAUCH_REITER))
  const [sicht] = useQueryState('sicht', parseAsString)
  const [monat] = useQueryState('monat', parseAsString)
  const reiter = reiterWaehlen(ansicht, sicht !== null || monat !== null)
  const library = useVerbrauchLibrary(quelle)
  const zurueckHref = quelle.art === 'slug' ? `/explore/${quelle.slug}` : '/library'
  const name = library.data?.label ?? (quelle.art === 'slug' ? quelle.slug : quelle.label)

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-8" data-verbrauch data-verbrauch-reiter={reiter}>
      <Link href={zurueckHref} className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('verbrauch.zurueck', { name })}
      </Link>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">{t('verbrauch.archivTitel')}</h1>
      <p className="mt-3 max-w-2xl text-neutral-500">{t('verbrauch.archivIntro')}</p>

      <div role="tablist" aria-label={t('verbrauch.reiterLabel')} className="mt-8 inline-flex flex-wrap gap-1 rounded-lg bg-neutral-100 p-1">
        {VERBRAUCH_REITER.map((wert) => (
          <button
            key={wert}
            type="button"
            role="tab"
            aria-selected={reiter === wert}
            onClick={() => void setAnsicht(wert)}
            className={`rounded-md px-4 py-2 text-sm font-medium ${reiter === wert ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-500 hover:text-neutral-900'}`}
          >
            {t(REITER_TEXT[wert])}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {reiter === 'ueberblick' && <VerbrauchUeberblick quelle={quelle} />}
        {reiter === 'fragen' && <VerbrauchFragen quelle={quelle} />}
        {reiter === 'aufbauen' && <VerbrauchAufbauen quelle={quelle} />}
      </div>
    </main>
  )
}
