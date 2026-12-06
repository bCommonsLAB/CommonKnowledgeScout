/**
 * @fileoverview Reiter „Uebersetzungen" in der Transformation (Datei-Vorschau im Archiv).
 *
 * @description
 * Eine Sprache waehlen, links das Original (nur lesen), rechts die Uebersetzung —
 * je Feld, der Seitentext je Abschnitt. Maschinelle Fassungen gelten als angenommen;
 * der Mensch korrigiert nur, wo etwas nicht stimmt, und seine Korrektur bleibt beim
 * Neu-Uebersetzen stehen. Zustand und Aktionen kommen aus `useDocTranslations`.
 */

import { useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@ks/ui'
import type { DocTranslationsHandle } from '@/hooks/library/job-report-tab/use-doc-translations'
import type { LocaleState, RowTarget, TranslationRow as Row } from '@/lib/doc-translations/types'
import { LanguageBar, localeName } from './language-bar'
import { TranslationRow } from './translation-row'

function targetOf(row: Row): RowTarget {
  return row.kind === 'section' && row.sectionIndex !== undefined
    ? { kind: 'section', index: row.sectionIndex }
    : { kind: 'field', fieldKey: row.fieldKey }
}

function summary(l: LocaleState): string {
  const parts = [
    l.counts.machine > 0 ? `${l.counts.machine} maschinell (gelten als angenommen)` : null,
    l.counts.manual > 0 ? `${l.counts.manual} von Hand` : null,
    l.counts.outdated > 0 ? `${l.counts.outdated} überholt` : null,
    l.counts.missing > 0 ? `${l.counts.missing} fehlen` : null,
  ]
  return parts.filter((p): p is string => p !== null).join(' · ')
}

/** Sprung aus der Story-Vorschau: Sprache waehlen, optional eine Zeile oeffnen. `nonce` macht jeden Sprung neu. */
export interface TranslationFocus {
  locale: string
  rowId?: string
  nonce: number
}

export function TranslationsTab({ handle, focus }: { handle: DocTranslationsHandle; focus?: TranslationFocus | null }) {
  const { state, loading, error, busy, act } = handle
  const [active, setActive] = useState<string | null>(focus?.locale ?? null)
  const [onlyOpen, setOnlyOpen] = useState(false)

  useEffect(() => {
    if (!focus) return
    setActive(focus.locale)
    setOnlyOpen(false)
  }, [focus])

  // Erste Sprache waehlen, sobald Daten da sind — und neu, wenn die gewaehlte verschwindet.
  useEffect(() => {
    const locales = state?.locales ?? []
    if (locales.length === 0) setActive(null)
    else if (!locales.some((l) => l.locale === active)) setActive(locales[0].locale)
  }, [state, active])

  if (error) return <div className="p-2 text-sm text-destructive">Übersetzungen konnten nicht geladen werden: {error}</div>
  if (loading || !state) return <div className="p-2 text-sm text-muted-foreground">Lade Übersetzungen…</div>
  if (!state.exists) {
    return <div className="p-2 text-sm text-muted-foreground">Zu dieser Datei gibt es noch keinen Galerie-Eintrag. Übersetzt wird, was publiziert ist.</div>
  }
  if (state.locales.length === 0) {
    return (
      <div className="p-2 text-sm text-muted-foreground">
        Für diese Library sind keine Zielsprachen eingestellt (Einstellungen → Übersetzungen).
      </div>
    )
  }

  const current = state.locales.find((l) => l.locale === active)
  const rows = current ? (onlyOpen ? current.rows.filter((r) => r.status === 'outdated' || r.status === 'missing') : current.rows) : []
  const isBusy = (action: string, target?: RowTarget) => busy === `${active}:${action}:${target ? JSON.stringify(target) : ''}`

  return (
    <div className="space-y-3">
      <LanguageBar
        sourceLocale={state.sourceLocale}
        locales={state.locales}
        active={active}
        onSelect={setActive}
        canEdit={state.canEdit}
        retranslating={isBusy('retranslate')}
        onRetranslate={() => active && void act(active, 'retranslate')}
      />

      {current ? (
        <>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[13px] font-medium">
              {localeName(current.locale)} · {current.rows.length} {current.rows.length === 1 ? 'Feld' : 'Felder'}
            </span>
            <span className="text-muted-foreground">{summary(current)}</span>
            <button
              type="button"
              aria-pressed={onlyOpen}
              onClick={() => setOnlyOpen((v) => !v)}
              className={`ml-auto rounded-full border px-2 py-0.5 text-[11px] font-medium ${onlyOpen ? 'border-foreground text-foreground' : 'text-muted-foreground'}`}
            >
              Nur Auffälliges
            </button>
          </div>

          {current.jobStatus === 'failed' ? (
            <div className="flex gap-2 rounded border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
              <span>Die letzte Übersetzung ist gescheitert{current.error ? `: ${current.error}` : '.'} Gezeigt wird der Stand davor.</span>
            </div>
          ) : null}
          {current.jobStatus === 'pending' ? <div className="text-xs text-muted-foreground">Die Übersetzung läuft. Die Ansicht aktualisiert sich von selbst.</div> : null}
          {current.sectionNote ? <div className="rounded border bg-muted/40 p-2 text-xs text-muted-foreground">{current.sectionNote}</div> : null}

          {current.orphans.map((o) => (
            <div key={`orphan-${o.index}`} className="space-y-1 rounded border border-amber-300 bg-amber-50 p-2 text-xs dark:bg-amber-950">
              <div className="font-medium">Korrektur ohne Abschnitt: Abschnitt {o.index + 1} gibt es im Original nicht mehr.</div>
              <div className="whitespace-pre-wrap break-words text-muted-foreground">{o.value}</div>
              {state.canEdit ? (
                <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy !== null} onClick={() => void act(current.locale, 'discard', { kind: 'orphan', index: o.index })}>
                  Korrektur verwerfen
                </Button>
              ) : null}
            </div>
          ))}

          <div className="overflow-hidden rounded border">
            <div className="grid grid-cols-[150px_minmax(0,1fr)_minmax(0,1fr)] gap-4 bg-muted px-3 py-2 text-[11px] font-medium text-muted-foreground">
              <span>Feld</span>
              <span>Original{state.sourceLocale ? ` (${state.sourceLocale.toUpperCase()})` : ''} · nur lesen</span>
              <span>{localeName(current.locale)}{state.canEdit ? ' · bearbeitbar' : ''}</span>
            </div>
            {rows.length === 0 ? (
              <div className="border-t px-3 py-3 text-xs text-muted-foreground">
                {onlyOpen ? 'Nichts Auffälliges in dieser Sprache.' : 'Dieser Dokumenttyp hat keine übersetzbaren Textfelder.'}
              </div>
            ) : (
              rows.map((row) => {
                const target = targetOf(row)
                return (
                  <TranslationRow
                    key={`${current.locale}:${row.id}`}
                    row={row}
                    canEdit={state.canEdit}
                    busy={busy !== null}
                    onSave={(value) => act(current.locale, 'save', target, value)}
                    onDiscard={() => void act(current.locale, 'discard', target)}
                    onKeep={() => void act(current.locale, 'keep', target)}
                    focusNonce={focus && focus.locale === current.locale && focus.rowId === row.id ? focus.nonce : undefined}
                  />
                )
              })
            )}
          </div>
        </>
      ) : null}
    </div>
  )
}
