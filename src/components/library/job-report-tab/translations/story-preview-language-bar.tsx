/**
 * @fileoverview Sprachumschalter der Story-Vorschau mit Sprung zur Korrektur.
 *
 * Die Vorschau bleibt lesend. Wer dort einen Fehler in der Uebersetzung sieht,
 * springt von hier direkt zur Zeile im Reiter „Uebersetzungen" und korrigiert dort.
 */

import { AlertTriangle, Languages, Pencil } from 'lucide-react'
import { Button } from '@ks/ui'
import type { DocTranslationsState, TranslationRow } from '@/lib/doc-translations/types'
import { localeName } from './language-bar'
import { StatusPill } from './status-pill'

interface StoryPreviewLanguageBarProps {
  state: DocTranslationsState
  /** `null` = Original. */
  locale: string | null
  onLocaleChange: (locale: string | null) => void
  /** Springt in den Reiter „Uebersetzungen"; mit `rowId` direkt in diese Zeile. */
  onCorrect: (locale: string, rowId?: string) => void
  untranslated: string[]
  rows: TranslationRow[]
}

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`rounded px-2 py-0.5 text-xs font-medium ${on ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
    >
      {children}
    </button>
  )
}

export function StoryPreviewLanguageBar({ state, locale, onLocaleChange, onCorrect, untranslated, rows }: StoryPreviewLanguageBarProps) {
  const current = state.locales.find((l) => l.locale === locale)
  const open = current ? current.counts.outdated + current.orphans.length : 0
  return (
    <div className="space-y-2 rounded-md bg-muted/60 px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <Languages className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="text-xs text-muted-foreground">Vorschau in</span>
        <div className="flex gap-0.5 rounded-md bg-muted p-0.5">
          <Choice on={locale === null} onClick={() => onLocaleChange(null)}>
            {state.sourceLocale ? `${state.sourceLocale.toUpperCase()} · ` : ''}Original
          </Choice>
          {state.locales.map((l) => (
            <Choice key={l.locale} on={l.locale === locale} onClick={() => onLocaleChange(l.locale)}>
              {l.locale.toUpperCase()}
            </Choice>
          ))}
        </div>
        {current ? (
          <>
            {open > 0 ? <StatusPill status="outdated" /> : null}
            <Button size="sm" variant="outline" className="ml-auto h-7 text-xs" onClick={() => onCorrect(current.locale)}>
              <Pencil className="mr-1 h-3.5 w-3.5" />
              Übersetzung korrigieren
            </Button>
          </>
        ) : null}
      </div>

      {current && current.jobStatus !== 'done' ? (
        <p className="text-xs text-muted-foreground">
          {current.jobStatus === 'pending' ? 'Die Übersetzung läuft noch.' : current.jobStatus === 'failed' ? 'Die letzte Übersetzung ist gescheitert; gezeigt wird der Stand davor.' : `${localeName(current.locale)} ist noch nicht übersetzt.`}
        </p>
      ) : null}
      {current && untranslated.length > 0 ? (
        <p className="flex gap-1.5 text-xs text-amber-700 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          <span>Im Original gezeigt, weil noch nicht übersetzt: {untranslated.join(', ')}</span>
        </p>
      ) : null}

      {current && rows.length > 0 ? (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">Felder und Abschnitte prüfen ({rows.length})</summary>
          <ul className="mt-1 divide-y rounded border bg-background">
            {rows.map((row) => (
              <li key={row.id} className="flex items-center gap-2 px-2 py-1.5">
                <span className="min-w-0 flex-1 truncate">{row.label}</span>
                <StatusPill status={row.status} />
                <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => onCorrect(current.locale, row.id)}>
                  {row.kind === 'section' ? 'Diesen Abschnitt korrigieren' : 'Korrigieren'}
                </Button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  )
}
