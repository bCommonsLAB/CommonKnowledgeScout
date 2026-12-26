"use client"

import { useQuery } from '@tanstack/react-query'
import type { ResteListe } from '@/lib/quelle-loeschen/reste-typen'

/** Reste geloeschter Dateien. Der Server liest dafuer den ganzen Speicher, deshalb kein stilles Nachladen. */
export function useReste(libraryId: string) {
  return useQuery({
    queryKey: ['reste', libraryId],
    queryFn: async (): Promise<ResteListe> => {
      const res = await fetch(`/api/library/${encodeURIComponent(libraryId)}/quellen/reste`, { cache: 'no-store' })
      const json = (await res.json().catch(() => ({}))) as ResteListe & { error?: string }
      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`)
      return json
    },
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
}
