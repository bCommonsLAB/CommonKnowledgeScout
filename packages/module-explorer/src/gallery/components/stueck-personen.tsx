'use client'

/**
 * „Hochgeladen von … · Aufbereitet von …“ (Welle Z1). Nur fuer Mitglieder: Die
 * Zeile fragt erst, wenn die Rolle stimmt, und der Server prueft sie erneut.
 * Benutzt von der Detailansicht und der Datei-Vorschau im Archiv.
 */

import { useEffect, useState } from 'react'
import { useTranslation } from '@ks/i18n/react'
import { useInstanz } from '../contexts/gallery-host-context'
import { useLibraryRole } from '../hooks/use-library-role'

type Person = { stand: 'bekannt'; name: string } | { stand: 'ohne_name' | 'unbekannt' | 'noch_nicht' }
interface Personen { hochgeladen: Person; aufbereitet: Person }

export interface StueckPersonenZeileProps {
  libraryId: string
  fileId: string
  fileName?: string
  /** Aendert sich der Wert, wird neu geladen (z. B. nach dem Aufbereiten). */
  stand?: string | number
  className?: string
}

export function StueckPersonenZeile({ libraryId, fileId, fileName, stand, className }: StueckPersonenZeileProps) {
  const { t } = useTranslation()
  const { isMember } = useLibraryRole(libraryId)
  const instanz = useInstanz()
  const [antwort, setAntwort] = useState<{ fuer: string; personen: Personen | 'fehler' } | null>(null)

  useEffect(() => {
    if (!isMember || !fileId) return
    let aktuell = true
    const lade = async (): Promise<Personen> => {
      const query = new URLSearchParams({ sourceId: fileId, ...(fileName ? { name: fileName } : {}) })
      const res = await instanz.fetch(`/api/library/${encodeURIComponent(libraryId)}/stueck-personen?${query}`, { cache: 'no-store' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return (await res.json()) as Personen
    }
    lade().then(
      (personen) => { if (aktuell) setAntwort({ fuer: fileId, personen }) },
      (error) => {
        console.warn('[stueck-personen] Laden fehlgeschlagen:', error)
        if (aktuell) setAntwort({ fuer: fileId, personen: 'fehler' })
      },
    )
    return () => { aktuell = false }
  }, [isMember, libraryId, fileId, fileName, stand, instanz])

  if (!isMember || antwort?.fuer !== fileId) return null
  const klassen = className ?? 'text-xs text-muted-foreground'
  if (antwort.personen === 'fehler') return <p className={klassen}>{t('stueck.ladefehler')}</p>

  const name = (p: Person): string => (p.stand === 'bekannt' ? p.name : p.stand === 'ohne_name' ? t('stueck.ohneName') : t('stueck.unbekannt'))
  const { hochgeladen, aufbereitet } = antwort.personen
  return (
    <p className={klassen}>
      {t('stueck.hochgeladenVon', { name: name(hochgeladen) })}
      {' · '}
      {aufbereitet.stand === 'noch_nicht' ? t('stueck.nochNicht') : t('stueck.aufbereitetVon', { name: name(aufbereitet) })}
    </p>
  )
}
