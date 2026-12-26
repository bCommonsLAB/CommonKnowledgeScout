/**
 * @fileoverview Eine Zeile im Reiter „Uebersetzungen": Feld, Original, Uebersetzung.
 *
 * Reiner Renderer: Die Zeile zeigt, was die Route liefert, und meldet Aktionen
 * nach oben. Gespeichert wird ausschliesslich ueber die Server-Route.
 */

import { useEffect, useRef, useState } from 'react'
import { Check, Loader2, Pencil } from 'lucide-react'
import { Button, Textarea } from '@ks/ui'
import type { TranslationRow as Row } from '@/lib/doc-translations/types'
import { StatusPill } from './status-pill'

interface TranslationRowProps {
  row: Row
  canEdit: boolean
  busy: boolean
  onSave: (value: string) => Promise<boolean>
  onDiscard: () => void
  onKeep: () => void
  /** Wechselt der Wert, springt die Zeile ins Bild und oeffnet sich zum Korrigieren (Sprung aus der Story-Vorschau). */
  focusNonce?: number
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString('de-DE')
}

export function TranslationRow({ row, canEdit, busy, onSave, onDiscard, onKeep, focusNonce }: TranslationRowProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (focusNonce === undefined) return
    rootRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    if (canEdit && row.translation !== null) setDraft(row.translation)
    // Nur auf einen neuen Sprung reagieren, nicht auf jede neue Fassung der Zeile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusNonce])
  const editing = draft !== null
  const isLong = row.kind === 'section' || row.original.length > 120

  const save = async () => {
    if (draft === null) return
    if (await onSave(draft)) setDraft(null)
  }

  return (
    <div ref={rootRef} className={`grid grid-cols-[150px_minmax(0,1fr)_minmax(0,1fr)] gap-4 border-t px-3 py-3 ${editing ? 'bg-muted/30' : ''}`}>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium break-words">{row.label}</span>
        <StatusPill status={row.status} />
      </div>

      <div className="whitespace-pre-wrap break-words text-[13px] leading-5 text-muted-foreground">{row.original}</div>

      <div className="flex min-w-0 flex-col gap-2">
        {editing ? (
          <>
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={isLong ? Math.min(16, Math.max(4, draft.split('\n').length + 1)) : 2}
              className="text-[13px] leading-5"
              autoFocus
            />
            <div className="flex items-center gap-2">
              <Button size="sm" className="h-7 text-xs" disabled={busy || draft.trim() === '' || draft === row.translation} onClick={() => void save()}>
                {busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Check className="mr-1 h-3.5 w-3.5" />}
                Speichern
              </Button>
              <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={busy} onClick={() => setDraft(null)}>
                Abbrechen
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Gespeichertes ist gegen Neu-Übersetzen geschützt. Sektions-Marker und Bild-Adressen müssen unverändert bleiben.
            </p>
          </>
        ) : (
          <>
            {row.translation !== null ? (
              <div className={`whitespace-pre-wrap break-words text-[13px] leading-5 ${row.status === 'outdated' ? 'text-muted-foreground' : ''}`}>{row.translation}</div>
            ) : (
              <div className="text-[13px] text-muted-foreground">Noch nicht übersetzt.</div>
            )}
            {row.manual ? (
              <p className="text-[11px] text-muted-foreground">
                Korrigiert am {formatDate(row.manual.at)} {row.manual.by ? `· ${row.manual.by} ` : ''}· wird beim Neu-Übersetzen nicht überschrieben
              </p>
            ) : null}
            {row.status === 'outdated' ? (
              <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                Das Original wurde geändert, nachdem diese Fassung entstand.
              </p>
            ) : null}
            {row.manual && row.machine !== null ? (
              <details className="text-[11px] text-muted-foreground">
                <summary className="cursor-pointer">Maschinelle Fassung zeigen</summary>
                <div className="mt-1 whitespace-pre-wrap break-words rounded border bg-muted/40 p-2">{row.machine}</div>
              </details>
            ) : null}
            {canEdit ? (
              <div className="flex flex-wrap items-center gap-1">
                {row.translation !== null ? (
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={busy} onClick={() => setDraft(row.translation ?? '')}>
                    <Pencil className="mr-1 h-3.5 w-3.5" />
                    Korrigieren
                  </Button>
                ) : null}
                {row.status === 'outdated' ? (
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={busy} onClick={onKeep}>
                    Fassung behalten
                  </Button>
                ) : null}
                {row.manual ? (
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={busy} onClick={onDiscard}>
                    Korrektur verwerfen
                  </Button>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}
