'use client'

/** Einwand aeussern: zeigt, worum es geht, und haelt erst auf Klick etwas fest. */

import { useCallback, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Alert, AlertDescription, Button, Label, Textarea } from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'
import { MAX_EINWAND, type EinwandAnsicht } from '@/types/library-einladung'
import { einladungsPfad, rufe } from './anfrage'

const text = (error: unknown): string => (error instanceof Error ? error.message : String(error))

export function EinwandFormular({ libraryId, einladungId }: { libraryId: string; einladungId: string }) {
  const { t } = useTranslation()
  const pfad = einladungsPfad(libraryId, `/${encodeURIComponent(einladungId)}/einwand`)
  const [ansicht, setAnsicht] = useState<EinwandAnsicht | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const [grund, setGrund] = useState('')
  const [sendet, setSendet] = useState(false)
  const [fertig, setFertig] = useState<'danke' | 'mailFehlt' | null>(null)

  const lade = useCallback(async () => {
    setFehler(null)
    try {
      setAnsicht(await rufe<EinwandAnsicht>(pfad))
    } catch (error) {
      setFehler(text(error))
    }
  }, [pfad])
  useEffect(() => { void lade() }, [lade])

  async function senden() {
    setSendet(true)
    setFehler(null)
    try {
      const { mailVersendet } = await rufe<{ mailVersendet: boolean }>(pfad, 'POST', { grund: grund.trim() })
      setFertig(mailVersendet ? 'danke' : 'mailFehlt')
    } catch (error) {
      setFehler(text(error))
    } finally {
      setSendet(false)
    }
  }

  const fehlerBox = fehler ? <Alert variant="destructive"><AlertDescription>{fehler}</AlertDescription></Alert> : null
  if (!ansicht) {
    if (!fehler) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    return <div className="space-y-3">{fehlerBox}<Button variant="outline" onClick={() => void lade()}>{t('einladung.nochmal')}</Button></div>
  }
  const von = ansicht.eingeladenVon ?? t('einladung.ohneNamen')
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p>{t('einladung.einwand.worum', { von, wen: ansicht.eingeladen ?? t('einladung.ohneNamen'), library: ansicht.libraryName })}</p>
        <p className="text-sm text-muted-foreground">
          {t('einladung.einwand.rolle', { rolle: t(`einladung.rollen.${ansicht.rolle}`) })} {t(`einladung.darf.${ansicht.rolle}`)}
        </p>
      </div>
      {ansicht.nachricht ? (
        <blockquote className="whitespace-pre-wrap break-words border-l-2 pl-3 text-sm">
          <span className="block text-xs text-muted-foreground">{t('einladung.einwand.nachricht', { von })}</span>
          {ansicht.nachricht}
        </blockquote>
      ) : null}
      {fertig ? <Alert><AlertDescription>{t(`einladung.einwand.${fertig}`)}</AlertDescription></Alert>
        : ansicht.schonGeaeussert ? <Alert><AlertDescription>{t('einladung.einwand.schon')}</AlertDescription></Alert> : (
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void senden() }}>
            <Label htmlFor="einwand-grund">{t('einladung.einwand.frage')}</Label>
            <Textarea id="einwand-grund" rows={5} required maxLength={MAX_EINWAND} value={grund} disabled={sendet} onChange={(e) => setGrund(e.target.value)} />
            <p className="text-xs text-muted-foreground">{t('einladung.einwand.hinweis')}</p>
            {fehlerBox}
            <Button type="submit" disabled={sendet || !grund.trim()}>
              {sendet ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}{t('einladung.einwand.senden')}
            </Button>
          </form>
        )}
    </div>
  )
}
