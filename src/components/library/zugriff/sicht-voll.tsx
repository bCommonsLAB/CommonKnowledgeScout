'use client'

/** Fassung fuer Owner und Co-Creators. „Einladen“ oeffnet den vorhandenen Dialog; hier wird nie selbst eingeladen. */

import { useState } from 'react'
import { ExternalLink, Loader2, RefreshCw, UserPlus } from 'lucide-react'
import { Button } from '@ks/ui'
import { EinladenDialog } from '@/components/einladung/einladen-dialog'
import type { ZugriffeVoll } from '@/types/library-zugriffe'
import { HinweisKasten } from './hinweis-kasten'
import { hinweisText } from './hinweis-text'
import { NichtSichtbarKarte } from './nicht-sichtbar'
import { PersonenTabelle } from './personen-tabelle'
import { SpeicherKarten } from './speicher-karten'
import type { Worte } from './worte'

interface Props {
  libraryId: string
  a: ZugriffeVoll
  w: Worte
  prueft: boolean
  onPruefen: () => void
  onEingeladen: () => void
}

const KNOPF = 'h-auto min-h-10 whitespace-normal text-[15px]'

export function SichtVoll({ libraryId, a, w, prueft, onPruefen, onEingeladen }: Props) {
  const { t } = w
  const [einladen, setEinladen] = useState(false)
  const fremde = a.hinweis.art === 'fremde' ? a.hinweis.personen : []
  const einzelner = fremde.length === 1 ? fremde[0].name : null
  const dreht = prueft ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4 shrink-0" aria-hidden />
  return (
    <>
      <HinweisKasten hinweis={hinweisText(a, w)}>
        {a.hinweis.art === 'fremde' ? (
          <>
            <Button className={KNOPF} onClick={() => setEinladen(true)}>
              <UserPlus className="h-4 w-4 shrink-0" aria-hidden />{einzelner ? t('zugriff.hinweis.fremde.einladenName', { name: einzelner }) : t('zugriff.hinweis.fremde.einladen')}
            </Button>
            {a.freigabeAdresse ? (
              <Button asChild variant="outline" className={`${KNOPF} text-foreground`}>
                <a href={a.freigabeAdresse} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4 shrink-0" aria-hidden />{t('zugriff.hinweis.fremde.oeffnen', w.speicher(a.speicher))}</a>
              </Button>
            ) : null}
          </>
        ) : a.hinweis.art === 'fehler' ? (
          <Button variant="outline" className={`${KNOPF} text-foreground`} disabled={prueft} onClick={onPruefen}>{dreht}{t('einladung.nochmal')}</Button>
        ) : null}
      </HinweisKasten>
      <SpeicherKarten a={a} w={w} />
      <PersonenTabelle a={a} w={w} />
      <NichtSichtbarKarte a={a} w={w} />
      {a.pruefbar ? (
        <div className="flex flex-col gap-2 text-[15px] sm:flex-row sm:items-center sm:gap-4">
          <Button variant="outline" className={KNOPF} disabled={prueft} onClick={onPruefen}>{dreht}{t(prueft ? 'zugriff.prueft' : 'zugriff.pruefen')}</Button>
          <span className="text-muted-foreground">{a.geprueftAm ? t('zugriff.zuletzt', { wann: w.wann(a.geprueftAm) }) : t('zugriff.nieGeprueft')}</span>
        </div>
      ) : null}
      <EinladenDialog
        libraryId={libraryId} open={einladen} onOpenChange={setEinladen} onGesendet={onEingeladen}
        vorschlag={fremde.map((p) => ({ email: p.email ?? '', name: p.name && !p.name.includes('@') ? p.name : '' }))}
      />
    </>
  )
}
