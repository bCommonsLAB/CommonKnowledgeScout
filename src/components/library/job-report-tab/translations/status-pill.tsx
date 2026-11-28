/**
 * @fileoverview Status-Zeichen fuer ein Feld oder einen Abschnitt einer Uebersetzung.
 *
 * Maschinelle Fassungen gelten als angenommen (oranger Haken, wie in der Werkbank);
 * hervorgehoben wird nur, was ein Mensch getan hat oder entscheiden muss.
 */

import { AlertTriangle, Check, Lock, Plus } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { RowStatus } from '@/lib/doc-translations/types'

interface PillStyle {
  label: string
  icon: LucideIcon
  className: string
}

const STYLES: Record<RowStatus, PillStyle> = {
  machine: { label: 'maschinell', icon: Check, className: 'bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-300' },
  manual: { label: 'von Hand', icon: Lock, className: 'bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300' },
  outdated: { label: 'überholt', icon: AlertTriangle, className: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300' },
  missing: { label: 'fehlt', icon: Plus, className: 'bg-muted text-muted-foreground' },
}

export function StatusPill({ status }: { status: RowStatus }) {
  const style = STYLES[status]
  const Icon = style.icon
  return (
    <span className={`inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${style.className}`}>
      <Icon className="h-3 w-3" />
      {style.label}
    </span>
  )
}
