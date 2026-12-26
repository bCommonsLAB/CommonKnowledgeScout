'use client'

/** „Alle Personen“: am Computer drei Spalten, am Telefon untereinander mit Beschriftung. */

import { Users } from 'lucide-react'
import { cn } from '@/lib/utils'
import { initialen } from '@/components/library/dabei/initialen'
import type { ZugriffeVoll, ZugriffZeile } from '@/types/library-zugriffe'
import { InitialenKreis, Karte } from './karte'
import type { Worte } from './worte'

const SPALTEN = 'md:grid md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] md:gap-4'

function Marke({ gelb, children }: { gelb: boolean; children: string }) {
  return (
    <span className={cn('inline-block rounded-md border px-2 py-0.5', gelb
      ? 'border-amber-300 bg-amber-100 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100'
      : 'border-border bg-muted/50 text-foreground')}>{children}</span>
  )
}

export function PersonenTabelle({ a, w }: { a: ZugriffeVoll; w: Worte }) {
  const { t } = w
  return (
    <Karte titel={t('zugriff.personen.titel')}>
      <div role="table" aria-label={t('zugriff.personen.titel')}>
        <div role="row" className={cn('hidden border-b pb-2 text-muted-foreground', SPALTEN)}>
          {(['person', 'raum', 'ordner'] as const).map((s) => <span key={s} role="columnheader">{t(`zugriff.personen.${s}`)}</span>)}
        </div>
        {a.zeilen.map((z, i) => <Zeile key={i} z={z} w={w} />)}
      </div>
    </Karte>
  )
}

function Zeile({ z, w }: { z: ZugriffZeile; w: Worte }) {
  const { t } = w
  const gruppe = z.art === 'gruppe'
  const name = gruppe ? (z.name ? t('zugriff.gruppe', { name: z.name }) : t('zugriff.gruppeOhneNamen')) : z.name ?? t('einladung.ohneNamen')
  const gelb = z.raum === 'nicht_eingeladen' || (z.raum === 'nicht_zugeordnet' && z.ordner !== 'gehoert')
  const besitz = { name: z.name ?? w.person(null).name }
  const zelle = (spalte: 'raum' | 'ordner', text: string) => (
    <div role="cell" className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 pl-12 md:mt-0 md:pl-0">
      <span className="text-muted-foreground md:hidden" aria-hidden>{t(`zugriff.personen.${spalte}`)}:</span>
      <Marke gelb={gelb}>{text}</Marke>
    </div>
  )
  return (
    <div role="row" className={cn('border-b py-3 last:border-b-0 last:pb-0 md:items-center', SPALTEN)}>
      <div role="cell" className="flex min-w-0 items-center gap-3">
        <InitialenKreis>{gruppe ? <Users className="h-4 w-4" /> : initialen(z.name)}</InitialenKreis>
        <div className="min-w-0">
          <div className="break-words font-medium">{name}{z.ich ? <span className="font-normal text-muted-foreground"> ({t('dabei.du')})</span> : null}</div>
          {z.eingeladenVon ? <div className="break-words text-muted-foreground">{t('dabei.eingeladenVon', { name: z.eingeladenVon.name ?? t('einladung.ohneNamen') })}</div> : null}
          {gruppe ? <div className="text-muted-foreground">{t('zugriff.personen.mitgliederUnsichtbar')}</div> : null}
          {z.adresse && z.adresse !== z.name ? <div className="break-all text-muted-foreground">{z.adresse}</div> : null}
        </div>
      </div>
      {zelle('raum', t(`zugriff.raum.${z.raum}`, besitz))}
      {zelle('ordner', t(`zugriff.ordner.${z.ordner}`, besitz))}
    </div>
  )
}
