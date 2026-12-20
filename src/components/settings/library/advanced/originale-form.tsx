"use client"

/**
 * Erweitert · Extraktion — Ablage und Anzeige des Originals (Welle Q2, Konzept v6 §2).
 * Zwei Config-Schluessel (`originalStorage`, `originalDisplay`), ein Speichern-Knopf.
 *
 * Die Library gibt die Vorgabe; jede Datei darf im Frontmatter abweichen
 * (`original_storage`, `original_display`), strenger wie lockerer (O-Q7).
 * Eine Kopie im Web-Speicher entsteht nur bei „Unsere Kopie“ und Freigabe
 * „öffentlich“. Der Server prueft die Werte beim Speichern noch einmal.
 */

import { useEffect, useState, type FormEvent } from 'react'
import { Card, CardContent, Label, RadioGroup, RadioGroupItem } from '@ks/ui'
import {
  ORIGINAL_DISPLAY_LABEL,
  ORIGINAL_DISPLAY_WERTE,
  ORIGINAL_STORAGE_LABEL,
  ORIGINAL_STORAGE_WERTE,
  originalEinstellungen,
  type OriginalDisplay,
  type OriginalStorage,
} from '@/lib/originale/originale'
import { useLibraryConfigPatch } from './use-library-config-patch'
import { NoLibrarySelected, SaveRow } from './advanced-form-shell'

const STORAGE_BEDEUTUNG: Readonly<Record<OriginalStorage, string>> = {
  keep: 'Das Original bleibt im Ordner der Library (Vorgabe, wie bisher).',
  process_only: 'KnowledgeScout verarbeitet das Original nur; im Web-Speicher landen keine Seitenbilder. Das Titelbild bleibt.',
}

const DISPLAY_BEDEUTUNG: Readonly<Record<OriginalDisplay, string>> = {
  link: 'Die Seite verlinkt das Original an seiner Adresse (original_url). Keine Kopie im Web-Speicher.',
  copy: 'Die Seite zeigt unsere Kopie aus dem Web-Speicher (Vorgabe, wie bisher). Nur bei Freigabe „öffentlich“.',
  none: 'Die Seite zeigt nichts vom Original. Die Fundstelle steht trotzdem, wenn sie bekannt ist.',
}

type Gespeichert = { storage: OriginalStorage; display: OriginalDisplay } | { fehler: string }

/** Gespeicherte Werte oder der Grund, warum sie unlesbar sind (kein stiller Ersatz). */
function gespeicherteWerte(config: { originalStorage?: unknown; originalDisplay?: unknown } | undefined): Gespeichert {
  try {
    const e = originalEinstellungen({ libraryConfig: config, frontmatter: [], wo: 'Library' })
    return { storage: e.storage.wert, display: e.display.wert }
  } catch (err) {
    console.error('[OriginaleForm] Gespeicherte Werte unlesbar:', err)
    return { fehler: err instanceof Error ? err.message : String(err) }
  }
}

function Auswahl<T extends string>(props: {
  idPrefix: string
  werte: readonly T[]
  label: Readonly<Record<T, string>>
  bedeutung: Readonly<Record<T, string>>
  wert: T
  onChange: (wert: T) => void
  disabled: boolean
}) {
  const { idPrefix, werte, label, bedeutung, wert, onChange, disabled } = props
  return (
    <RadioGroup
      value={wert}
      onValueChange={(v) => {
        const treffer = werte.find((w) => w === v)
        if (!treffer) { console.error(`[OriginaleForm] Unerwarteter Wert: "${v}"`); return }
        onChange(treffer)
      }}
      className="space-y-2"
    >
      {werte.map((w) => (
        <div key={w} className="flex items-start gap-2">
          <RadioGroupItem id={`${idPrefix}-${w}`} value={w} disabled={disabled} className="mt-0.5" />
          <Label htmlFor={`${idPrefix}-${w}`} className="space-y-0.5 font-normal">
            <span className="font-medium">{label[w]}</span>
            <span className="block text-sm text-muted-foreground">{bedeutung[w]}</span>
          </Label>
        </div>
      ))}
    </RadioGroup>
  )
}

export function OriginaleForm() {
  const { activeLibrary, isLoading, patchConfig } = useLibraryConfigPatch()
  const gespeichert = gespeicherteWerte(activeLibrary?.config)
  const ok = 'storage' in gespeichert ? gespeichert : null
  const [storage, setStorage] = useState<OriginalStorage>(ok?.storage ?? 'keep')
  const [display, setDisplay] = useState<OriginalDisplay>(ok?.display ?? 'copy')

  useEffect(() => {
    if (ok) { setStorage(ok.storage); setDisplay(ok.display) }
  }, [ok?.storage, ok?.display]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!activeLibrary) return <NoLibrarySelected />

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    await patchConfig({ originalStorage: storage, originalDisplay: display }, 'Ablage und Anzeige des Originals aktualisiert')
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Card>
        <CardContent className="space-y-4 pt-6">
          <div className="space-y-1">
            <h4 className="text-base font-medium">Original ablegen und zeigen</h4>
            <p className="text-sm text-muted-foreground">
              Vorgabe für alle Dateien der Library. Eine Datei kann im Frontmatter abweichen
              (<code>original_storage</code>, <code>original_display</code>). Die Fundstelle
              (<code>source</code>, <code>source_url</code>) steht immer auf der Seite, wenn sie bekannt ist.
            </p>
          </div>
          {'fehler' in gespeichert ? (
            <p className="text-sm text-destructive">Gespeicherter Wert unlesbar: {gespeichert.fehler}</p>
          ) : null}
          <div className="space-y-2">
            <h5 className="text-sm font-medium">Nach der Verarbeitung</h5>
            <Auswahl idPrefix="original-storage" werte={ORIGINAL_STORAGE_WERTE} label={ORIGINAL_STORAGE_LABEL}
              bedeutung={STORAGE_BEDEUTUNG} wert={storage} onChange={setStorage} disabled={isLoading} />
          </div>
          <div className="space-y-2">
            <h5 className="text-sm font-medium">Auf der Seite</h5>
            <Auswahl idPrefix="original-display" werte={ORIGINAL_DISPLAY_WERTE} label={ORIGINAL_DISPLAY_LABEL}
              bedeutung={DISPLAY_BEDEUTUNG} wert={display} onChange={setDisplay} disabled={isLoading} />
          </div>
          {storage === 'process_only' && display === 'copy' ? (
            <p className="text-sm text-amber-700 dark:text-amber-400">
              „Nur verarbeiten“ und „Unsere Kopie“ passen nicht zusammen: Es gibt keine Kopie, also auch keinen Link.
            </p>
          ) : null}
        </CardContent>
      </Card>
      <SaveRow isLoading={isLoading} isDirty={!ok || storage !== ok.storage || display !== ok.display} />
    </form>
  )
}
