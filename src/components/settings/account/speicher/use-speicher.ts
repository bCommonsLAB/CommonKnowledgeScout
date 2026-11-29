"use client"

/**
 * Daten der Konto-Seite „Speicher". Spricht nur mit `/api/admin/speicher/**`.
 * Die Aufschluesselung einer Library wird erst geladen, wenn ihre Zeile
 * aufgeklappt ist — sie liest alle Dokumente der Library durch.
 */

import { useQuery } from "@tanstack/react-query"
import type { LibraryAufschluesselung } from "@/lib/speicher/library-aufschluesseln"
import type { SpeicherUebersicht } from "@/lib/speicher/zuordnen"

const BASE = "/api/admin/speicher"

export interface SpeicherAntwort extends SpeicherUebersicht {
  stand: string
  fehler: Array<{ name: string; grund: string }>
}

async function lesen<T>(antwort: Response): Promise<T> {
  if (!antwort.ok) {
    const body = (await antwort.json().catch((error: unknown) => {
      console.debug("[useSpeicher] Fehlerantwort ohne JSON:", error)
      return null
    })) as { error?: string } | null
    throw new Error(body?.error ?? `HTTP ${antwort.status}`)
  }
  return (await antwort.json()) as T
}

export function useSpeicher() {
  return useQuery({
    queryKey: ["speicher-admin"],
    queryFn: async () => lesen<SpeicherAntwort>(await fetch(BASE, { cache: "no-store" })),
    staleTime: 60_000,
  })
}

export function useLibraryAufschluesselung(libraryId: string, aktiv: boolean) {
  return useQuery({
    queryKey: ["speicher-admin", libraryId],
    queryFn: async () => lesen<LibraryAufschluesselung>(await fetch(`${BASE}/${encodeURIComponent(libraryId)}`, { cache: "no-store" })),
    enabled: aktiv,
    staleTime: 5 * 60_000,
  })
}
