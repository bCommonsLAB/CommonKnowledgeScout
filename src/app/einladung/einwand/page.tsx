'use client'

/**
 * `/einladung/einwand?library=…&einladung=…`: Ziel des Knopfs „Einwand äußern“ in
 * der Mail. Verlangt Anmeldung (Middleware); der Aufruf allein loest nichts aus.
 */

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslation } from '@ks/i18n/react'
import { EinwandFormular } from '@/components/einladung/einwand-formular'

function Inhalt() {
  const { t } = useTranslation()
  const params = useSearchParams()
  const library = params?.get('library')
  const einladung = params?.get('einladung')
  if (!library || !einladung) return <p className="text-sm text-destructive">{t('einladung.einwand.linkFehlt')}</p>
  return <EinwandFormular key={`${library}/${einladung}`} libraryId={library} einladungId={einladung} />
}

export default function EinwandPage() {
  const { t } = useTranslation()
  return (
    <div className="mx-auto w-full max-w-xl space-y-4 overflow-y-auto p-6">
      <h1 className="text-xl font-semibold">{t('einladung.einwand.titel')}</h1>
      <Suspense><Inhalt /></Suspense>
    </div>
  )
}
