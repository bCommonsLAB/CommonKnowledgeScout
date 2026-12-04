/**
 * @fileoverview Zustand des Bereichs „Sprachfassungen" (ADR 0014).
 *
 * Laedt je Sprache die Texte der Library (Ort, Grundtext, Fassung) ueber
 * `/api/libraries/[id]/text-fassungen` und speichert nur geaenderte Fassungen.
 */

'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Locale } from '@ks/i18n'

export interface FassungZeileDto {
  ort: string
  text: string
  fassung: string
}

interface Antwort { zeilen?: FassungZeileDto[]; geaendert?: string[]; error?: string }

export function useTextFassungen(libraryId: string | null, sprache: Locale) {
  const [zeilen, setZeilen] = useState<FassungZeileDto[]>([])
  const [entwurf, setEntwurf] = useState<Record<string, string>>({})
  const [laedt, setLaedt] = useState(false)
  const [speichert, setSpeichert] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)

  const uebernimm = useCallback((neu: FassungZeileDto[]) => {
    setZeilen(neu)
    setEntwurf(Object.fromEntries(neu.map((z) => [z.ort, z.fassung])))
  }, [])

  useEffect(() => {
    if (!libraryId) return
    let aktiv = true
    setLaedt(true)
    setFehler(null)
    fetch(`/api/libraries/${encodeURIComponent(libraryId)}/text-fassungen?sprache=${sprache}`)
      .then(async (res) => {
        const json = (await res.json()) as Antwort
        if (!res.ok) throw new Error(json.error || res.statusText)
        if (aktiv) uebernimm(json.zeilen ?? [])
      })
      .catch((error: unknown) => { if (aktiv) setFehler(error instanceof Error ? error.message : String(error)) })
      .finally(() => { if (aktiv) setLaedt(false) })
    return () => { aktiv = false }
  }, [libraryId, sprache, uebernimm])

  const geaendert = useMemo(
    () => Object.fromEntries(zeilen.filter((z) => (entwurf[z.ort] ?? '') !== z.fassung).map((z) => [z.ort, entwurf[z.ort] ?? ''])),
    [zeilen, entwurf],
  )

  const speichere = useCallback(async (): Promise<number> => {
    if (!libraryId) throw new Error('Keine Library gewählt')
    setSpeichert(true)
    setFehler(null)
    try {
      const res = await fetch(`/api/libraries/${encodeURIComponent(libraryId)}/text-fassungen`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sprache, fassungen: geaendert }),
      })
      const json = (await res.json()) as Antwort
      if (!res.ok) throw new Error(json.error || res.statusText)
      uebernimm(json.zeilen ?? [])
      return json.geaendert?.length ?? 0
    } catch (error) {
      setFehler(error instanceof Error ? error.message : String(error))
      throw error
    } finally {
      setSpeichert(false)
    }
  }, [libraryId, sprache, geaendert, uebernimm])

  const setze = useCallback((ort: string, wert: string) => setEntwurf((alt) => ({ ...alt, [ort]: wert })), [])

  return { zeilen, entwurf, setze, geaendert, speichere, laedt, speichert, fehler }
}
