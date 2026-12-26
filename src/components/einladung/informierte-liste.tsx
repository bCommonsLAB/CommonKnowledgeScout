'use client'

/** „Diese Personen werden in etwa einer Stunde gesammelt informiert“: steht im Dialog VOR dem Absenden. */

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Alert, AlertDescription, Button } from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'
import type { EinladungsVorschau } from '@/types/library-einladung'

/** So viele stehen sofort da; der Rest ist mit einem Klick vollstaendig zu sehen. */
const SOFORT_SICHTBAR = 6

interface Props {
  vorschau: EinladungsVorschau | null
  ladefehler: boolean
  onNochmal: () => void
}

export function InformierteListe({ vorschau, ladefehler, onNochmal }: Props) {
  const { t } = useTranslation()
  const [alle, setAlle] = useState(false)

  if (ladefehler) {
    return (
      <Alert variant="destructive">
        <AlertDescription className="space-y-2">
          <p>{t('einladung.ladefehler')}</p>
          <Button type="button" size="sm" variant="outline" onClick={onNochmal}>{t('einladung.nochmal')}</Button>
        </AlertDescription>
      </Alert>
    )
  }
  if (!vorschau) {
    return <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{t('einladung.laedt')}</p>
  }
  const { informierte } = vorschau
  const gezeigt = alle ? informierte : informierte.slice(0, SOFORT_SICHTBAR)
  return (
    <section aria-labelledby="einladung-kreis" className="space-y-2 rounded-md border bg-muted/40 p-3 text-sm">
      {informierte.length === 0 ? <p>{t('einladung.kreisLeer')}</p> : (
        <>
          <h3 id="einladung-kreis" className="font-medium">{t('einladung.kreisTitel')}</h3>
          <ul className="space-y-1">
            {gezeigt.map((p, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-x-3">
                <span className="min-w-0 break-words">{p.name ?? t('einladung.ohneNamen')}</span>
                <span className="text-muted-foreground">{t(`einladung.rollen.${p.rolle}`)}</span>
              </li>
            ))}
          </ul>
          {informierte.length > SOFORT_SICHTBAR ? (
            <Button type="button" variant="link" size="sm" className="h-auto p-0" aria-expanded={alle} onClick={() => setAlle(!alle)}>
              {alle ? t('einladung.wenigerZeigen') : t('einladung.alleZeigen', { anzahl: informierte.length })}
            </Button>
          ) : null}
        </>
      )}
      <p className="text-muted-foreground">{t('einladung.kreisSatz')}</p>
    </section>
  )
}
