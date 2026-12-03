"use client"

import * as React from "react"
import { useLlmModels } from "@ks/api-client"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Label,
} from '@ks/ui'
import { bewerteModellAuswahl } from "./llm-model-auswahl-stand"
import { FremderModellEintrag, ModellAuswahlHinweisText } from "./llm-model-hinweis"

/**
 * LLM-Modell für Dropdown-Auswahl
 */
export interface LlmModelOption {
  /** Modell-ID (z.B. 'google/gemini-2.5-flash') */
  modelId: string
  /** Anzeigename (z.B. 'Gemini 2.5 Flash') */
  name: string
  /** Beschreibung der Stärken */
  strengths?: string
}

interface LlmModelSelectorProps {
  /** Aktuell ausgewähltes Modell (modelId) */
  value?: string
  /** Callback bei Änderung */
  onChange?: (value: string) => void
  /** Verfügbare Modelle (wenn nicht gesetzt, werden sie automatisch geladen) */
  models?: LlmModelOption[]
  /** Ladezustand */
  isLoading?: boolean
  /** Placeholder-Text wenn kein Modell ausgewählt */
  placeholder?: string
  /** Label für das Feld (optional) */
  label?: string
  /** Label-Breite für Alignment (z.B. 'w-12') */
  labelClassName?: string
  /** Zusätzliche CSS-Klassen für den Trigger */
  triggerClassName?: string
  /** Beschreibungstext unter dem Select */
  description?: string
  /** ID für das Select-Element */
  id?: string
  /** Deaktiviert das Select */
  disabled?: boolean
  /** Variante: 'compact' für Pipeline-Sheet, 'form' für Settings-Formulare */
  variant?: 'compact' | 'form'
}

// Spezieller Wert für "kein Default" (Radix UI erlaubt keine leeren Strings)
const NONE_VALUE = "__none__"

function ModellEintraege({ models, kompakt }: { models: LlmModelOption[]; kompakt: boolean }) {
  return (
    <>
      {models.map((model) => (
        <SelectItem key={model.modelId} value={model.modelId} className={kompakt ? "text-xs" : "text-sm"}>
          <div className="flex flex-col">
            <span>{model.name}</span>
            {model.strengths && (
              <span className={`${kompakt ? 'text-[10px]' : 'text-xs'} text-muted-foreground`}>
                {model.strengths}
              </span>
            )}
          </div>
        </SelectItem>
      ))}
    </>
  )
}

/**
 * Wiederverwendbare Komponente für LLM-Modell-Auswahl.
 * Lädt Modelle automatisch von /api/public/llm-models, wenn keine übergeben werden.
 * Ein gespeicherter Wert, der nicht in der Liste steht, wird sichtbar markiert
 * und darunter gewarnt; ein Ladefehler wird als solcher gezeigt.
 */
export function LlmModelSelector({
  value,
  onChange,
  models: externalModels,
  isLoading: externalLoading,
  placeholder = "Standard",
  label,
  labelClassName = "w-12",
  triggerClassName,
  description,
  id = "llm-model",
  disabled = false,
  variant = 'compact',
}: LlmModelSelectorProps) {
  // Automatisches Laden der Modelle ueber @ks/api-client, wenn keine externen
  // Modelle uebergeben wurden (Welle M2 — Beweis-Ziel fuer den Core-API-Client).
  const modelsQuery = useLlmModels('public', { enabled: externalModels === undefined })
  React.useEffect(() => {
    if (externalModels === undefined && modelsQuery.isError) {
      console.error('[LlmModelSelector] Fehler beim Laden der LLM-Modelle:', modelsQuery.error)
    }
  }, [externalModels, modelsQuery.isError, modelsQuery.error])

  const internalModels = React.useMemo<LlmModelOption[]>(
    () => (modelsQuery.data ?? []).map((m) => ({
      modelId: m.modelId || '',
      name: m.name || m.modelId || '',
      strengths: m.strengths || undefined,
    })),
    [modelsQuery.data],
  )

  // Verwende externe Modelle wenn vorhanden, sonst die per Client geladenen
  const models = externalModels ?? internalModels
  const isLoading = externalLoading ?? (externalModels === undefined && modelsQuery.isLoading)
  const ladeFehler = externalModels === undefined && modelsQuery.isError
    ? (modelsQuery.error instanceof Error ? modelsQuery.error.message : String(modelsQuery.error))
    : null
  const hinweis = bewerteModellAuswahl({ value, modelIds: models.map((m) => m.modelId), isLoading, ladeFehler })
  const gewaehlt = value?.trim() ?? ''
  // Gespeicherter Wert ausserhalb der Liste: bekommt einen eigenen Eintrag, sonst bliebe das Feld leer.
  const fremderWert = !isLoading && gewaehlt !== '' && !models.some((m) => m.modelId === gewaehlt) ? gewaehlt : null

  // Keine Modelle, kein gespeicherter Wert, kein Fehler: nichts rendern
  if (!isLoading && models.length === 0 && hinweis.art === 'keiner') {
    return null
  }

  // Kompakte Variante für Pipeline-Sheet (mit Label inline)
  if (variant === 'compact') {
    return (
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          {label && (
            <Label htmlFor={id} className={`text-xs text-muted-foreground whitespace-nowrap ${labelClassName}`}>
              {label}
            </Label>
          )}
          {isLoading ? (
            <Skeleton className="h-8 flex-1" />
          ) : (
            <Select value={gewaehlt} onValueChange={(v) => onChange?.(v)} disabled={disabled}>
              <SelectTrigger id={id} className={`h-8 text-xs text-left justify-start ${triggerClassName || 'flex-1'}`}>
                <SelectValue placeholder={placeholder} />
              </SelectTrigger>
              <SelectContent>
                <FremderModellEintrag value={fremderWert} hinweis={hinweis} className="text-xs" />
                <ModellEintraege models={models} kompakt />
              </SelectContent>
            </Select>
          )}
        </div>
        <ModellAuswahlHinweisText hinweis={hinweis} kompakt />
      </div>
    )
  }

  // Form-Variante für Settings-Formulare (volle Breite, mit Beschreibung)
  return (
    <div className="space-y-2">
      {label && (
        <Label htmlFor={id} className="text-sm font-medium">
          {label}
        </Label>
      )}
      {isLoading ? (
        <Skeleton className="h-9 w-full" />
      ) : (
        <Select
          value={gewaehlt !== '' ? gewaehlt : NONE_VALUE}
          onValueChange={(v) => onChange?.(v === NONE_VALUE ? "" : v)}
          disabled={disabled}
        >
          <SelectTrigger id={id} className={`h-9 w-full text-left justify-start ${triggerClassName || ''}`}>
            <SelectValue placeholder={placeholder} />
          </SelectTrigger>
          <SelectContent>
            {/* Option für "kein Default" / Standard-Verhalten */}
            <SelectItem value={NONE_VALUE} className="text-sm">
              <span className="text-muted-foreground">(kein Default)</span>
            </SelectItem>
            <FremderModellEintrag value={fremderWert} hinweis={hinweis} className="text-sm" />
            <ModellEintraege models={models} kompakt={false} />
          </SelectContent>
        </Select>
      )}
      <ModellAuswahlHinweisText hinweis={hinweis} />
      {description && (
        <p className="text-sm text-muted-foreground">
          {description}
        </p>
      )}
    </div>
  )
}
