'use client'

/**
 * Der Einladungsdialog (Owner 26.12.2026), derselbe fuer Owner, Co-Creators und
 * Moderation: Vor dem Absenden steht da, wer informiert wird. Welche Rollen zur
 * Wahl stehen, sagt der Server.
 */

import { useEffect, useState, type FormEvent } from 'react'
import { Loader2, Mail } from 'lucide-react'
import {
  Alert, AlertDescription, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
  Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea,
} from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'
import { toast } from 'sonner'
import { MAX_NACHRICHT, type EinladeRolle } from '@/types/library-einladung'
import { InformierteListe } from './informierte-liste'
import { useEinladen, type EinladungsErgebnis, type EinladungsFormular } from './use-einladen'

interface Props {
  libraryId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onGesendet?: () => void
}

/** Gast zuerst: die Rolle mit den wenigsten Rechten ist vorgewaehlt. */
const LEER: EinladungsFormular = { email: '', rolle: 'reader', name: '', nachricht: '' }

export function EinladenDialog({ libraryId, open, onOpenChange, onGesendet }: Props) {
  const { t } = useTranslation()
  const { vorschau, ladefehler, fehler, sendet, lade, sende } = useEinladen(libraryId, open)
  const [formular, setFormular] = useState(LEER)
  const setze = (teil: Partial<EinladungsFormular>) => setFormular((f) => ({ ...f, ...teil }))
  useEffect(() => setFormular(LEER), [libraryId])

  function melde(e: EinladungsErgebnis) {
    const informiert = e.informiert === 0 ? t('einladung.informiertKeine') : e.informiert === 1 ? t('einladung.informiertEine') : t('einladung.informiert', { anzahl: e.informiert })
    const text = e.nichtErreicht > 0 ? `${informiert} ${t('einladung.nichtErreicht', { anzahl: e.nichtErreicht })}` : informiert
    if (e.mailVersendet) toast.success(t('einladung.gesendet'), { description: text })
    else toast.warning(t('einladung.mailFehlt'), { description: text })
  }

  async function absenden(ereignis: FormEvent) {
    ereignis.preventDefault()
    // Der Dialog haengt im Seitenbaum; ein Formular darum herum soll nicht mitgehen.
    ereignis.stopPropagation()
    const ergebnis = await sende(formular)
    if (!ergebnis) return
    melde(ergebnis)
    setFormular(LEER)
    onOpenChange(false)
    onGesendet?.()
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!sendet) onOpenChange(o) }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={(e) => void absenden(e)} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t('einladung.titel')}</DialogTitle>
            <DialogDescription>{t('einladung.einleitung')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="einladung-email">{t('einladung.email')}</Label>
            <Input id="einladung-email" type="email" required autoComplete="off" value={formular.email} disabled={sendet} onChange={(e) => setze({ email: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="einladung-name">{t('einladung.name')}</Label>
            <Input id="einladung-name" maxLength={100} autoComplete="off" value={formular.name} disabled={sendet} onChange={(e) => setze({ name: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="einladung-rolle">{t('einladung.rolle')}</Label>
            <Select value={formular.rolle} disabled={sendet || !vorschau} onValueChange={(rolle) => setze({ rolle: rolle as EinladeRolle })}>
              <SelectTrigger id="einladung-rolle"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(vorschau?.rollen ?? [formular.rolle]).map((r) => <SelectItem key={r} value={r}>{t(`einladung.rollen.${r}`)}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-sm text-muted-foreground" aria-live="polite">{t(`einladung.darf.${formular.rolle}`)}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="einladung-nachricht">{t('einladung.nachricht')}</Label>
            <Textarea id="einladung-nachricht" rows={3} maxLength={MAX_NACHRICHT} value={formular.nachricht} disabled={sendet} onChange={(e) => setze({ nachricht: e.target.value })} />
            <p className="text-xs text-muted-foreground">{t('einladung.nachrichtHinweis')}</p>
          </div>
          <InformierteListe vorschau={vorschau} ladefehler={ladefehler} onNochmal={() => void lade()} />
          {fehler ? <Alert variant="destructive"><AlertDescription>{t('einladung.fehler')} {fehler}</AlertDescription></Alert> : null}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" disabled={sendet} onClick={() => onOpenChange(false)}>{t('einladung.abbrechen')}</Button>
            <Button type="submit" disabled={sendet || !vorschau || !formular.email.trim()}>
              {sendet ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
              {t(sendet ? 'einladung.sendet' : 'einladung.senden')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
