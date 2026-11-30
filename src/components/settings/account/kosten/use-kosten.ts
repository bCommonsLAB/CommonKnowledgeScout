"use client"

/**
 * Server-Zustand der Konto-Seite „Kosten" (Wellen K7 und K6). Spricht nur mit
 * `/api/admin/kosten/**` und `/api/admin/speicher/**`; die Routen prüfen den
 * Admin selbst.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { LibraryAufschluesselung } from "@/lib/speicher/library-aufschluesseln"
import type { KostenLibrary, KostenUebersicht } from "@/types/admin-kosten"

const BASE = "/api/admin/kosten"
const SPEICHER = "/api/admin/speicher"

export async function lesen<T>(antwort: Response): Promise<T> {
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

/** Eine Library mit den Schritten der Erschließung und ihrer Datenhaltung im Monat `JJJJ-MM`. */
export function useKostenLibrary(libraryId: string, monat: string): Zustand<KostenLibrary> {
  const q = useQuery({
    queryKey: ["admin-kosten-library", libraryId, monat],
    queryFn: async () => lesen<KostenLibrary>(await fetch(`${BASE}/${encodeURIComponent(libraryId)}?month=${encodeURIComponent(monat)}`)),
    retry: false,
  })
  return { daten: q.data ?? null, laedt: q.isPending, fehler: q.isError ? fehlerText(q.error) : null }
}

/**
 * Aufschlüsselung einer Library, jetzt gemessen. Erst auf Knopfdruck (`aktiv`):
 * Die Route liest alle Dokumente der Library einmal durch.
 */
export function useAufschluesselung(libraryId: string, aktiv: boolean): Zustand<LibraryAufschluesselung> {
  const q = useQuery({
    queryKey: ["admin-speicher-library", libraryId],
    queryFn: async () => lesen<LibraryAufschluesselung>(await fetch(`${SPEICHER}/${encodeURIComponent(libraryId)}`)),
    enabled: aktiv,
    retry: false,
    staleTime: 5 * 60_000,
  })
  return { daten: q.data ?? null, laedt: aktiv && q.isPending, fehler: q.isError ? fehlerText(q.error) : null }
}

/** „Schnappschuss jetzt nehmen" für den laufenden Monat; danach werden die Kosten-Sichten neu geladen. */
export function useSchnappschussNehmen() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async () => lesen<{ monat: string; genommenAm: string }>(await fetch(`${SPEICHER}/schnappschuss`, { method: "POST" })),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["admin-kosten"] }),
        client.invalidateQueries({ queryKey: ["admin-kosten-library"] }),
      ])
    },
    onError: (error) => console.error("[useSchnappschussNehmen] Schnappschuss gescheitert:", error),
  })
}
