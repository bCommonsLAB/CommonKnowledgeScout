/** Karte mit Ueberschrift; Schrift mindestens 15 px, auch am Telefon. */

import type { ReactNode } from 'react'
import { Card } from '@ks/ui'
import { cn } from '@/lib/utils'

export function Karte({ titel, className, children }: { titel: string; className?: string; children: ReactNode }) {
  return (
    <Card className={cn('flex flex-col gap-3 p-4 text-[15px] sm:p-5', className)}>
      <h2 className="text-base font-semibold">{titel}</h2>
      {children}
    </Card>
  )
}

/** Blauer Kasten in einer Karte. */
export function BlauerKasten({ symbol, children }: { symbol?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-md border border-blue-200 bg-blue-50 p-3 text-blue-950 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-100">
      {symbol}
      <div className="min-w-0 break-words">{children}</div>
    </div>
  )
}

export function InitialenKreis({ children }: { children: ReactNode }) {
  return <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-[15px] font-medium" aria-hidden>{children}</span>
}
