'use client'

/**
 * „Was ist neu?“ der aktiven Library: `/library/neues` (Welle Z1, Teil C).
 * Nur der Montagepunkt — die Liste liegt in `components/library/neuigkeiten-liste`.
 */

import { useActiveLibraryId, useLibraries } from '@ks/shell/react'
import { useTranslation } from '@ks/i18n/react'
import { useLibraryRole } from '@ks/module-explorer/react'
import { NeuigkeitenListe } from '@/components/library/neuigkeiten-liste'

export default function LibraryNeuesPage() {
  const { t } = useTranslation()
  const libraryId = useActiveLibraryId()
  const library = useLibraries().find((l) => l.id === libraryId)
  const { isMember, isLoading } = useLibraryRole(libraryId)

  const hinweis = !library || isLoading ? t('neues.keineLibrary') : !isMember ? t('neues.nurMitglieder') : null
  return (
    // Der Archiv-Rahmen begrenzt die Hoehe; die Seite rollt in sich.
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-4 p-6">
        <h1 className="text-xl font-semibold">{t('neues.titel')}{library ? ` · ${library.label}` : ''}</h1>
        {hinweis ? <p className="text-sm text-muted-foreground">{hinweis}</p> : <NeuigkeitenListe key={libraryId} libraryId={libraryId} />}
      </div>
    </div>
  )
}
