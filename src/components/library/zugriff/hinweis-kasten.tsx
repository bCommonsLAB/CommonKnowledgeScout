'use client'

/** Der eine Hinweis oben: Symbol, Titel und Satz sagen dasselbe wie die Farbe. */

import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { HinweisText, Ton } from './hinweis-text'

const FARBE: Readonly<Record<Ton, string>> = {
  gelb: 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100',
  gruen: 'border-green-300 bg-green-50 text-green-950 dark:border-green-800 dark:bg-green-950/40 dark:text-green-100',
  ruhig: 'border-border bg-muted/50 text-foreground',
}
const SYMBOL = { gelb: AlertTriangle, gruen: CheckCircle2, ruhig: Info } as const

export function HinweisKasten({ hinweis, children }: { hinweis: HinweisText; children?: ReactNode }) {
  const Symbol = SYMBOL[hinweis.ton]
  return (
    <section role="status" className={cn('flex gap-3 rounded-lg border p-4 sm:p-5', FARBE[hinweis.ton])}>
      <Symbol className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 space-y-1">
        <h2 className="break-words text-base font-semibold">{hinweis.titel}</h2>
        <p className="break-words text-[15px]">{hinweis.text}</p>
        {children ? <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:flex-wrap">{children}</div> : null}
      </div>
    </section>
  )
}
