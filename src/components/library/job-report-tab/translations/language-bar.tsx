/**
 * @fileoverview Sprachauswahl im Reiter „Uebersetzungen": Original links, Zielsprachen als Chips.
 */

import { ArrowRight, Check, Loader2, Lock, RefreshCw } from 'lucide-react'
import { Button } from '@ks/ui'
import type { LocaleState } from '@/lib/doc-translations/types'

const LOCALE_NAMES: Record<string, string> = { de: 'Deutsch', en: 'English', it: 'Italiano', fr: 'Français', es: 'Español' }

/** Anzeige-Name einer Sprache; unbekannte Kuerzel zeigen sich selbst. */
export function localeName(locale: string): string {
  return LOCALE_NAMES[locale] ?? locale.toUpperCase()
}

/** Kurzer Hinweis am Chip — nur, wenn etwas Aufmerksamkeit braucht oder gerade laeuft. */
function chipNote(l: LocaleState): { text: string; className: string } | null {
  if (l.jobStatus === 'pending') return { text: 'läuft', className: 'bg-muted text-muted-foreground' }
  if (l.jobStatus === 'failed') return { text: 'fehlgeschlagen', className: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300' }
  if (l.jobStatus === 'missing') return { text: 'fehlt', className: 'bg-muted text-muted-foreground' }
  const open = l.counts.outdated + l.orphans.length
  if (open > 0) return { text: `${open} überholt`, className: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300' }
  return null
}

interface LanguageBarProps {
  sourceLocale: string | null
  locales: LocaleState[]
  active: string | null
  onSelect: (locale: string) => void
  canEdit: boolean
  retranslating: boolean
  onRetranslate: () => void
}

export function LanguageBar({ sourceLocale, locales, active, onSelect, canEdit, retranslating, onRetranslate }: LanguageBarProps) {
  const current = locales.find((l) => l.locale === active)
  const running = retranslating || current?.jobStatus === 'pending'
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 rounded-md border bg-muted px-2.5 py-1.5 text-xs">
        <Lock className="h-3 w-3 text-muted-foreground" />
        <span className="font-semibold">{sourceLocale ? sourceLocale.toUpperCase() : '?'}</span>
        <span className="text-muted-foreground">Original</span>
      </span>
      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
      {locales.map((l) => {
        const note = chipNote(l)
        const on = l.locale === active
        return (
          <button
            key={l.locale}
            type="button"
            onClick={() => onSelect(l.locale)}
            aria-pressed={on}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs ${on ? 'border-foreground bg-background ring-1 ring-foreground' : 'bg-background hover:bg-muted/50'}`}
          >
            {l.jobStatus === 'pending' ? <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" /> : null}
            {l.jobStatus === 'done' && !note ? <Check className="h-3 w-3 text-orange-600" /> : null}
            <span className="font-semibold">{l.locale.toUpperCase()}</span>
            <span className="text-muted-foreground">{localeName(l.locale)}</span>
            {note ? <span className={`rounded-full px-1.5 text-[10px] font-medium ${note.className}`}>{note.text}</span> : null}
          </button>
        )
      })}
      {canEdit && current ? (
        <Button size="sm" variant="outline" className="ml-auto h-8 text-xs" disabled={running} onClick={onRetranslate}>
          {running ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1 h-3.5 w-3.5" />}
          {localeName(current.locale)} {current.jobStatus === 'missing' ? 'übersetzen' : 'neu übersetzen'}
        </Button>
      ) : null}
    </div>
  )
}
