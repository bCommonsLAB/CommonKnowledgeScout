"use client"

/**
 * Liste „Was ist neu?“ (Welle Z1, Teil C): eine Zeile je Ereignis, juengste
 * zuerst. Reiner Renderer; die Daten holt `useNeuigkeiten`.
 */

import { Button } from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'
import { useNeuigkeiten } from '@/hooks/use-neuigkeiten'
import type { Neuigkeit } from '@/lib/urheberschaft/person'

export function NeuigkeitenListe({ libraryId }: { libraryId: string }) {
  const { t, locale } = useTranslation()
  const { data, isPending, isError, hasNextPage, fetchNextPage, isFetchingNextPage } = useNeuigkeiten(libraryId)

  if (isPending) return <p className="text-sm text-muted-foreground">{t('neues.laedt')}</p>
  if (!data) return <p className="text-sm text-destructive">{t('neues.ladefehler')}</p>
  if (!data.pages[0].aufzeichnung) return <p className="text-sm text-muted-foreground">{t('neues.keineAufzeichnung')}</p>

  const zeit = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' })
  const person = (e: Neuigkeit): string => (e.person.stand === 'bekannt' ? e.person.name : t(e.person.stand === 'ohne_name' ? 'stueck.ohneName' : 'stueck.unbekannt'))
  const eintraege = data.pages.flatMap((seite) => seite.eintraege)
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">{t('neues.abWann')}</p>
      {eintraege.length === 0 ? <p className="text-sm">{t('neues.leer')}</p> : (
        <ul className="divide-y">
          {eintraege.map((e, i) => (
            <li key={`${e.zeit}-${i}`} className="py-2 text-sm">
              <div className="break-words">
                <span className="font-medium">{e.name ?? t('neues.ohneDateiname')}</span>{' '}
                <span>{t(`neues.aktion.${e.aktion}`)}</span>
              </div>
              <div className="text-xs text-muted-foreground">
                {person(e)} · <time dateTime={e.zeit}>{zeit.format(new Date(e.zeit))}</time>
              </div>
            </li>
          ))}
        </ul>
      )}
      {isError ? <p className="text-sm text-destructive">{t('neues.ladefehler')}</p> : null}
      {hasNextPage ? (
        <Button variant="outline" size="sm" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>{t('neues.aeltere')}</Button>
      ) : null}
    </div>
  )
}
