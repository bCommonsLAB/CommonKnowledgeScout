'use client'

/**
 * QR-Code zum Eintrag und darunter der Weg zum Etikett, für alle sichtbar.
 * Ohne öffentliche Adresse der Library gibt es nichts zu zeigen.
 */

import { useCallback, useEffect, useState } from 'react'
import QRCode from 'react-qr-code'
import { Printer } from 'lucide-react'
import { Button } from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'
import { useLibraries } from '@ks/shell/react'
import { etikettAdresse } from '@/lib/etikett/etikett-adresse'
import { EtikettVorschau } from './etikett-vorschau'

interface Props {
  libraryId: string
  docSlug: string | null
  titel: string
  art?: string
}

export function EtikettBereich({ libraryId, docSlug, titel, art }: Props) {
  const { t } = useTranslation()
  const auftritt = useLibraries().find((l) => l.id === libraryId)?.config?.publicPublishing
  const [origin, setOrigin] = useState('')
  const [offen, setOffen] = useState(false)
  const schliessen = useCallback(() => setOffen(false), [])
  useEffect(() => { setOrigin(window.location.origin) }, [])
  useEffect(() => { setOffen(false) }, [libraryId, docSlug])

  const adresse = etikettAdresse({ origin, librarySlug: auftritt?.slugName, docSlug })
  if (!adresse || !docSlug) return null

  return (
    <section className="mb-6 rounded-lg border border-border bg-card p-4">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-foreground">{t('gallery.etikett.ueberschrift')}</h2>
      <div className="flex flex-col items-start gap-3">
        <div role="img" aria-label={t('gallery.etikett.qrBeschreibung')} className="rounded bg-white p-3">
          <QRCode value={adresse} level="M" size={128} bgColor="#ffffff" fgColor="#000000" />
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setOffen(true)}>
          <Printer className="mr-2 h-4 w-4" />{t('gallery.etikett.oeffnen')}
        </Button>
      </div>
      {offen ? <EtikettVorschau inhalt={{ adresse, titel, art, kennung: docSlug, logoUrl: auftritt?.logoUrl || undefined }} onSchliessen={schliessen} /> : null}
    </section>
  )
}
