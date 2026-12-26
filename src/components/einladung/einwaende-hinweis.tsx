'use client'

/** Einwaende an einer Einladung oder Mitgliedschaft; sie sperren nichts von selbst. */

import { MessageSquareWarning } from 'lucide-react'
import { useTranslation } from '@ks/i18n/react'

/** `von`: Name, in den Verwaltungslisten des Owners die Adresse; `null` = ohne Namen. */
interface GezeigterEinwand {
  von: string | null
  grund: string
  zeit: string | Date
}

export function EinwaendeHinweis({ einwaende }: { einwaende: GezeigterEinwand[] | undefined }) {
  const { t, locale } = useTranslation()
  if (!einwaende || einwaende.length === 0) return null
  const datum = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' })
  return (
    <ul className="mt-1 space-y-1">
      {einwaende.map((e, i) => (
        <li key={i} className="flex gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-2 text-xs font-normal">
          <MessageSquareWarning className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 whitespace-pre-wrap break-words">
            <span className="font-medium">{t('einladung.einwand.titelListe', { von: e.von ?? t('einladung.ohneNamen') })}</span>
            {' · '}{datum.format(new Date(e.zeit))}{'\n'}{e.grund}
          </span>
        </li>
      ))}
    </ul>
  )
}
