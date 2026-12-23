'use client'

/**
 * Sprachmodell fuer Fragen (Owner 23.12.2026).
 *
 * Reihenfolge: eigene Wahl der Person → Chat-Modell der Library
 * (`chat.models.chat`) → erstes Modell der oeffentlichen Liste. Das Story-Atom
 * traegt nur die EIGENE Wahl; leer heisst „keine, es gilt die Vorgabe". So
 * nimmt niemand die Vorgabe einer Library in die naechste mit.
 */

import { useCallback, useEffect, useMemo } from 'react'
import { useLlmModels } from '@ks/api-client'
import { waehleFragenModell } from '@ks/contracts'
import { useActiveLibrary } from '@ks/shell/react'

const SPEICHER = 'story-context-llmModel'

export interface StoryModell {
  /** Damit wird gefragt; leer, solange nichts feststeht. */
  modell: string
  /** Was fuer eine Wahl zu speichern ist: leer, wenn sie der Vorgabe entspricht. */
  alsEigeneWahl: (modell: string) => string
}

export function useStoryModell(eigeneWahl: string, setEigeneWahl: (modell: string) => void): StoryModell {
  const libraryModell = useActiveLibrary()?.config?.chat?.models?.chat?.trim() ?? ''
  // `/api/llm-models` kann fuer anonyme Nutzer als 404 maskiert sein — darum die oeffentliche Liste (geteilter Cache).
  const { data: modelle, error } = useLlmModels('public')

  useEffect(() => {
    if (error) console.error('[useStoryModell] Sprachmodelle nicht ladbar:', error)
    else if (modelle?.length === 0) console.warn('[useStoryModell] Keine Modelle in der Datenbank gefunden')
  }, [modelle, error])

  // Eine gemerkte Wahl, die es nicht mehr gibt, wird geloescht. Aeltere Browser merkten sich die Mongo-_id.
  useEffect(() => {
    if (!modelle || modelle.length === 0 || !eigeneWahl) return
    if (modelle.some((m) => m.modelId === eigeneWahl)) return
    const ersatz = modelle.find((m) => m._id === eigeneWahl)?.modelId ?? ''
    console.warn(`[useStoryModell] Gemerktes Modell "${eigeneWahl}" gibt es nicht mehr — ${ersatz ? `jetzt "${ersatz}"` : 'es gilt die Vorgabe'}`)
    setEigeneWahl(ersatz)
    try {
      localStorage.setItem(SPEICHER, JSON.stringify(ersatz))
    } catch (error) {
      console.error('[useStoryModell] Modell nicht speicherbar:', error)
    }
  }, [modelle, eigeneWahl, setEigeneWahl])

  const vorgabe = useMemo(() => (modelle ? waehleFragenModell(modelle, libraryModell) : ''), [modelle, libraryModell])

  useEffect(() => {
    if (modelle && modelle.length > 0 && libraryModell && vorgabe !== libraryModell) {
      console.warn(`[useStoryModell] Chat-Modell der Library "${libraryModell}" ist nicht aktiv — es gilt "${vorgabe}"`)
    }
  }, [modelle, libraryModell, vorgabe])

  const alsEigeneWahl = useCallback((modell: string) => (modell === vorgabe ? '' : modell), [vorgabe])
  return { modell: eigeneWahl || vorgabe, alsEigeneWahl }
}
