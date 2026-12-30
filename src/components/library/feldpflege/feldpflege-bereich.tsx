'use client'

/**
 * „Angaben bearbeiten“ an einem veröffentlichten Eintrag (ADR 0011, Nachtrag
 * 30.12.2026). Sichtbar nur für Angemeldete, die Felder pflegen dürfen; ob das so
 * ist, sagt der Server. Fremde lösen keine Anfrage aus.
 */

import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, Pencil } from 'lucide-react'
import { Button } from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'
import { useLibraryRole } from '@ks/module-explorer/react'
import { PflegeFormular } from './pflege-formular'

interface Props {
  libraryId: string
  fileId: string
  /** Nach dem Speichern: Eintrag neu laden. */
  onGespeichert: () => void
}

async function frageRecht(libraryId: string): Promise<boolean> {
  const antwort = await fetch(`/api/libraries/${encodeURIComponent(libraryId)}/me/feldpflege`, { cache: 'no-store' })
  if (!antwort.ok) throw new Error(`Recht auf Feldpflege nicht prüfbar (${antwort.status})`)
  return ((await antwort.json()) as { darf?: boolean }).darf === true
}

export function FeldpflegeBereich({ libraryId, fileId, onGespeichert }: Props) {
  const { t } = useTranslation()
  const { isSignedIn, userEmail } = useLibraryRole(libraryId)
  const recht = useQuery({ queryKey: ['feldpflege-recht', libraryId, userEmail], queryFn: () => frageRecht(libraryId), enabled: isSignedIn })
  const [offen, setOffen] = useState(false)
  const [gespeichert, setGespeichert] = useState(false)
  useEffect(() => { setOffen(false); setGespeichert(false) }, [libraryId, fileId])
  useEffect(() => { if (recht.error) console.error('[feldpflege]', recht.error) }, [recht.error])

  if (!isSignedIn || recht.data !== true) return null

  if (offen) {
    return (
      <PflegeFormular
        key={fileId}
        libraryId={libraryId}
        fileId={fileId}
        onSchliessen={() => setOffen(false)}
        onGespeichert={() => { setOffen(false); setGespeichert(true); onGespeichert() }}
      />
    )
  }
  return (
    <div className="mb-6 flex flex-wrap items-center gap-3">
      <Button type="button" variant="outline" onClick={() => { setGespeichert(false); setOffen(true) }}>
        <Pencil className="mr-2 h-4 w-4" />{t('gallery.feldpflege.bearbeiten')}
      </Button>
      <span role="status" className="flex items-center gap-1 text-sm text-muted-foreground">
        {gespeichert ? <><Check className="h-4 w-4" />{t('gallery.feldpflege.gespeichert')}</> : null}
      </span>
    </div>
  )
}
