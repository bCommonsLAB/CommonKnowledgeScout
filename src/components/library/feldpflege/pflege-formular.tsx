'use client'

/** Eingabemaske der pflegbaren Felder; Laden, Fehler und Konflikt eingeschlossen. */

import type { FormEvent } from 'react'
import { Loader2 } from 'lucide-react'
import { Alert, AlertDescription, Button } from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'
import { PflegeFeld } from './pflege-feld'
import { useFeldpflege } from './use-feldpflege'

interface Props {
  libraryId: string
  fileId: string
  onGespeichert: () => void
  onSchliessen: () => void
}

export function PflegeFormular({ libraryId, fileId, onGespeichert, onSchliessen }: Props) {
  const { t } = useTranslation()
  const { felder, entwurf, geaendert, meldung, speichert, lade, speichere, setze } = useFeldpflege(libraryId, fileId)

  async function absenden(ereignis: FormEvent) {
    ereignis.preventDefault()
    ereignis.stopPropagation()
    if (await speichere()) onGespeichert()
  }

  // Ohne Felder hilft nur neu laden; bei einem Konflikt gilt der angezeigte Stand nicht mehr.
  const neuLaden = meldung !== null && (felder === null || meldung.code === 'konflikt')

  return (
    <form noValidate onSubmit={(e) => void absenden(e)} className="mb-6 space-y-4 rounded-lg border border-border bg-card p-4">
      <h2 className="text-sm font-semibold">{t('gallery.feldpflege.titel')}</h2>
      {felder === null && !meldung ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="h-4 w-4 animate-spin" />{t('gallery.feldpflege.laedt')}
        </p>
      ) : null}
      {felder?.map((feld) => (
        <PflegeFeld key={feld.key} feld={feld} wert={entwurf[feld.key] ?? ''} gesperrt={speichert} onChange={(wert) => setze(feld.key, wert)} />
      ))}
      {meldung ? (
        <Alert variant="destructive">
          <AlertDescription className="text-foreground">{meldung.text || t('gallery.feldpflege.netzfehler')}</AlertDescription>
        </Alert>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" disabled={speichert} onClick={onSchliessen}>{t('gallery.feldpflege.abbrechen')}</Button>
        {neuLaden ? (
          <Button key="laden" type="button" onClick={() => void lade()}>{t('gallery.feldpflege.neuLaden')}</Button>
        ) : (
          <Button key="speichern" type="submit" disabled={speichert || geaendert.length === 0}>
            {speichert ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {t(speichert ? 'gallery.feldpflege.speichert' : 'gallery.feldpflege.speichern')}
          </Button>
        )}
      </div>
    </form>
  )
}
