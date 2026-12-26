'use client'

/** Knopf „Person einladen“ samt Dialog, fuer die Einstellungen. */

import { useState } from 'react'
import { UserPlus } from 'lucide-react'
import { Button } from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'
import { EinladenDialog } from './einladen-dialog'

export function EinladenKnopf({ libraryId, onGesendet }: { libraryId: string; onGesendet?: () => void }) {
  const { t } = useTranslation()
  const [offen, setOffen] = useState(false)
  return (
    <>
      <Button onClick={() => setOffen(true)}><UserPlus className="mr-2 h-4 w-4" />{t('einladung.knopf')}</Button>
      <EinladenDialog libraryId={libraryId} open={offen} onOpenChange={setOffen} onGesendet={onGesendet} />
    </>
  )
}
