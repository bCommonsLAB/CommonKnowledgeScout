'use client'

/**
 * Der Einladungsdialog (Owner 26.12.2026), derselbe fuer Owner, Co-Creators und
 * Moderation: Vor dem Absenden steht da, wer informiert wird. Welche Rollen zur
 * Wahl stehen, sagt der Server. Mehrere Personen gehen in einem Absenden; danach
 * steht je Person da, was geschah.
 */

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Loader2, Mail } from 'lucide-react'
import {
  Alert, AlertDescription, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
  Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch, Textarea,
} from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'
import { MAX_NACHRICHT, MAX_PERSONEN, type EinladenAntwort, type EinladeRolle } from '@/types/library-einladung'
import { LEERE_ZEILE, type PersonZeile } from './adressen'
import { EinladungsErgebnis } from './einladungs-ergebnis'
import { InformierteListe } from './informierte-liste'
import { PersonenFelder } from './personen-felder'
import { ausgefuellt, useEinladen, type EinladungsFormular } from './use-einladen'

interface Props {
  libraryId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onGesendet?: () => void
  /** Beim Oeffnen eingetragene Personen; fehlt die Adresse, traegt man sie ein. */
  vorschlag?: PersonZeile[]
}

/** Gast zuerst: die Rolle mit den wenigsten Rechten ist vorgewaehlt. */
const LEER: EinladungsFormular = { personen: [LEERE_ZEILE], rolle: 'reader', nachricht: '', feldpflege: false }

export function EinladenDialog({ libraryId, open, onOpenChange, onGesendet, vorschlag }: Props) {
  const { t } = useTranslation()
  const { vorschau, ladefehler, fehler, sendet, lade, sende } = useEinladen(libraryId, open)
  const [formular, setFormular] = useState(LEER)
  const [antwort, setAntwort] = useState<EinladenAntwort | null>(null)
  const setze = (teil: Partial<EinladungsFormular>) => setFormular((f) => ({ ...f, ...teil }))
  useEffect(() => { setFormular(LEER); setAntwort(null) }, [libraryId])
  const vorgeschlagen = useRef(vorschlag)
  vorgeschlagen.current = vorschlag
  useEffect(() => {
    if (!open || !vorgeschlagen.current?.length) return
    setFormular({ ...LEER, personen: vorgeschlagen.current.slice(0, MAX_PERSONEN) })
    setAntwort(null)
  }, [open])

  async function absenden(ereignis: FormEvent) {
    ereignis.preventDefault()
    // Der Dialog haengt im Seitenbaum; ein Formular darum herum soll nicht mitgehen.
    ereignis.stopPropagation()
    const neu = await sende(formular)
    if (!neu) return
    setAntwort(neu)
    if (neu.personen.some((p) => p.ergebnis === 'eingeladen')) onGesendet?.()
  }

  const personen = ausgefuellt(formular.personen)
  /** Zeilen, die man verbessern oder noch einmal versuchen kann. */
  const uebrig = antwort?.personen.filter((p) => p.ergebnis === 'ungueltig' || p.ergebnis === 'fehler') ?? []

  function schliesse(auf: boolean) {
    if (sendet) return
    if (!auf && antwort) beginneNeu()
    onOpenChange(auf)
  }
  function beginneNeu() {
    setAntwort(null)
    setFormular(LEER)
  }
  function verbessere() {
    const namen = new Map(personen.map((p) => [p.email.trim().toLowerCase(), p.name]))
    setze({ personen: uebrig.map((p) => ({ email: p.email, name: namen.get(p.email.trim().toLowerCase()) ?? '' })) })
    setAntwort(null)
    void lade()
  }

  if (antwort) {
    return (
      <Dialog open={open} onOpenChange={schliesse}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t(antwort.personen.some((p) => p.ergebnis === 'eingeladen') ? 'einladung.gesendet' : 'einladung.fehler')}</DialogTitle>
            <DialogDescription>{t('einladung.ergebnisText')}</DialogDescription>
          </DialogHeader>
          <EinladungsErgebnis antwort={antwort} />
          <DialogFooter className="gap-2">
            {uebrig.length > 0 ? <Button type="button" variant="outline" onClick={verbessere}>{t('einladung.verbessern')}</Button> : null}
            <Button type="button" onClick={() => schliesse(false)}>{t('einladung.fertig')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <Dialog open={open} onOpenChange={schliesse}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <form noValidate onSubmit={(e) => void absenden(e)} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t('einladung.titel')}</DialogTitle>
            <DialogDescription>{t('einladung.einleitung')}</DialogDescription>
          </DialogHeader>
          <PersonenFelder zeilen={formular.personen} gesperrt={sendet} onChange={(neue) => setze({ personen: neue })} />
          <div className="space-y-1.5">
            <Label htmlFor="einladung-rolle">{t('einladung.rolle')}</Label>
            <Select value={formular.rolle} disabled={sendet || !vorschau} onValueChange={(rolle) => setze({ rolle: rolle as EinladeRolle })}>
              <SelectTrigger id="einladung-rolle"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(vorschau?.rollen ?? [formular.rolle]).map((r) => <SelectItem key={r} value={r}>{t(`einladung.rollen.${r}`)}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-sm text-muted-foreground" aria-live="polite">{t(`einladung.darf.${formular.rolle}`)}</p>
            {formular.rolle === 'contributor' && vorschau?.feldpflegeMoeglich ? (
              <div className="flex items-start gap-2 pt-1">
                <Switch id="einladung-feldpflege" checked={formular.feldpflege} disabled={sendet} onCheckedChange={(feldpflege) => setze({ feldpflege })} />
                <div>
                  <Label htmlFor="einladung-feldpflege">{t('einladung.feldpflege')}</Label>
                  <p className="text-xs text-muted-foreground">{t('einladung.feldpflegeText')}</p>
                </div>
              </div>
            ) : null}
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
            <Button type="submit" disabled={sendet || !vorschau || personen.length === 0 || personen.length > MAX_PERSONEN}>
              {sendet ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
              {sendet ? t('einladung.sendet') : personen.length > 1 ? t('einladung.sendenMehrere', { anzahl: personen.length }) : t('einladung.senden')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
