"use client"

/**
 * Server-Zustand der Konto-Seite „Kosten" (Welle K7). Spricht nur mit
 * `/api/admin/kosten/**`; die Routen prüfen den Admin selbst.
 */

import { useQuery } from "@tanstack/react-query"
import type { KostenLibrary, KostenUebersicht } from "@/types/admin-kosten"

const BASE = "/api/admin/kosten"

async function lesen<T>(antwort: Response): Promise<T> {
  if (!antwort.ok) {
    const body = (await antwort.json().catch((error: unknown) => {
      console.debug("[useKosten] Fehlerantwort ohne JSON:", error)
      return null
    })) as { error?: string } | null
    throw new Error(body?.error ?? `HTTP ${antwort.status}`)
  }
  return (await antwort.json()) as T
}

interface Zustand<T> {
  daten: T | null
  laedt: boolean
  /** Meldung des Servers; null ohne Fehler. */
  fehler: string | null
}

function fehlerText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Alle Libraries: Erstellen gesamt, Befragen im Monat `JJJJ-MM`. */
export function useKostenUebersicht(monat: string): Zustand<KostenUebersicht> {
  const q = useQuery({
    queryKey: ["admin-kosten", monat],
    queryFn: async () => lesen<KostenUebersicht>(await fetch(`${BASE}?month=${encodeURIComponent(monat)}`)),
    retry: false,
  })
  return { daten: q.data ?? null, laedt: q.isPending, fehler: q.isError ? fehlerText(q.error) : null }
}

/** Eine Library mit den Schritten der Erschließung. */
export function useKostenLibrary(libraryId: string): Zustand<KostenLibrary> {
  const q = useQuery({
    queryKey: ["admin-kosten-library", libraryId],
    queryFn: async () => lesen<KostenLibrary>(await fetch(`${BASE}/${encodeURIComponent(libraryId)}`)),
    retry: false,
  })
  return { daten: q.data ?? null, laedt: q.isPending, fehler: q.isError ? fehlerText(q.error) : null }
}
