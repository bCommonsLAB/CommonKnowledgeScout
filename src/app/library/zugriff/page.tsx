'use client'

/** `/library/zugriff?library=…`: „Wer hat Zugriff?“; ohne Angabe die aktive Library. Nur der Montagepunkt. */

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslation } from '@ks/i18n/react'
import { useActiveLibraryId } from '@ks/shell/react'
import { ZugriffSeite } from '@/components/library/zugriff/zugriff-seite'

function Inhalt() {
  const { t } = useTranslation()
  const aktiv = useActiveLibraryId()
  const libraryId = useSearchParams()?.get('library') || aktiv
  if (!libraryId) return <p className="text-[15px] text-muted-foreground">{t('zugriff.ohneRaum')}</p>
  return <ZugriffSeite key={libraryId} libraryId={libraryId} />
}

export default function LibraryZugriffPage() {
  return (
    // Der Archiv-Rahmen begrenzt die Hoehe; die Seite rollt in sich.
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1008px] space-y-4 p-4 sm:p-6">
        <Suspense><Inhalt /></Suspense>
      </div>
    </div>
  )
}
