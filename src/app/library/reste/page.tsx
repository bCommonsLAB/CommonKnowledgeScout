'use client'

/**
 * Reste geloeschter Dateien der aktiven Library: `/library/reste`.
 * Nur der Montagepunkt — die Liste liegt in `components/library/reste-liste`.
 */

import { useActiveLibraryId, useLibraries } from '@ks/shell/react'
import { useTranslation } from '@ks/i18n/react'
import { useLibraryRole } from '@ks/module-explorer/react'
import { ResteListe } from '@/components/library/reste-liste'

export default function LibraryRestePage() {
  const { t } = useTranslation()
  const libraryId = useActiveLibraryId()
  const library = useLibraries().find((l) => l.id === libraryId)
  const { isMember, isLoading } = useLibraryRole(libraryId)

  const hinweis = !library || isLoading ? t('neues.keineLibrary') : !isMember ? t('neues.nurMitglieder') : null
  return (
    // Der Archiv-Rahmen begrenzt die Hoehe; die Seite rollt in sich.
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-4 p-6">
        <h1 className="text-xl font-semibold">{t('reste.titel')}{library ? ` · ${library.label}` : ''}</h1>
        {hinweis ? <p className="text-sm text-muted-foreground">{hinweis}</p> : <ResteListe key={libraryId} libraryId={libraryId} />}
      </div>
    </div>
  )
}
