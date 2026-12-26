'use client'

/**
 * „Wer ist das?“: Die Person waehlt selbst, wer hinter einem Konto im Speicher
 * steht. Nichts ist vorausgewaehlt und nichts wird nach Namen vorgeschlagen.
 * Der Dialog sagt dazu, dass sich dadurch kein Recht aendert.
 */

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useMutation } from '@tanstack/react-query'
import { Alert, AlertDescription, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Label, RadioGroup, RadioGroupItem } from '@ks/ui'
import { AnfrageFehler, rufe } from '@/components/einladung/anfrage'
import type { ZugriffeAnsicht, ZugriffeVoll, ZuKlaeren } from '@/types/library-zugriffe'
import type { Worte } from './worte'

const NIEMAND = 'niemand'

interface Props {
  libraryId: string
  a: ZugriffeVoll
  w: Worte
  person: ZuKlaeren
  onZu: () => void
  onGeklaert: (neu: ZugriffeAnsicht) => void
}

export function KlaerenDialog({ libraryId, a, w, person, onZu, onGeklaert }: Props) {
  const { t } = w
  const [wahl, setWahl] = useState(person.gewaehlt === null ? NIEMAND : person.gewaehlt ?? '')
  const senden = useMutation({
    mutationFn: () => rufe<ZugriffeAnsicht>(`/api/libraries/${encodeURIComponent(libraryId)}/zugriffe/zuordnung`, 'POST', { person: person.konto, mitglied: wahl === NIEMAND ? null : wahl }),
    onSuccess: onGeklaert,
  })
  const name = person.name ?? t('zugriff.hinweis.fremde.jemand')
  const zeile = (wert: string, text: string, zusatz?: string) => (
    <Label key={wert} htmlFor={`wer-${wert}`} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border p-3 text-[15px] font-normal leading-snug">
      <RadioGroupItem value={wert} id={`wer-${wert}`} className="shrink-0" />
      <span className="min-w-0 break-words">{text}{zusatz ? <span className="block text-muted-foreground">{zusatz}</span> : null}</span>
    </Label>
  )
  return (
    <Dialog open onOpenChange={(offen) => { if (!offen) onZu() }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-words pr-6">{t('zugriff.klaeren.titel', { name })}</DialogTitle>
          <DialogDescription className="text-[15px]">{t('zugriff.klaeren.text', { ...w.speicher(a.speicher), name })}</DialogDescription>
        </DialogHeader>
        <RadioGroup value={wahl} onValueChange={setWahl} aria-label={t('zugriff.klaeren.titel', { name })}>
          {a.auswahl.map((p) => zeile(p.mitglied, `${p.name ?? t('einladung.ohneNamen')}${p.ich ? ` (${t('dabei.du')})` : ''}`, t(`zugriff.raum.${p.raum}`, w.person(p.name))))}
          {zeile(NIEMAND, t('zugriff.klaeren.niemand'))}
        </RadioGroup>
        <p className="text-[15px] text-muted-foreground">{t('zugriff.klaeren.keinRecht')}</p>
        {senden.error ? <Alert variant="destructive"><AlertDescription className="text-[15px]">{t(senden.error instanceof AnfrageFehler && senden.error.status === 409 ? 'zugriff.klaeren.geaendert' : 'zugriff.klaeren.fehler')}</AlertDescription></Alert> : null}
        <DialogFooter className="gap-2">
          <Button variant="outline" className="text-[15px]" onClick={onZu}>{t('zugriff.klaeren.abbrechen')}</Button>
          <Button className="text-[15px]" disabled={!wahl || senden.isPending} onClick={() => senden.mutate()}>
            {senden.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}{t('zugriff.klaeren.speichern')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
