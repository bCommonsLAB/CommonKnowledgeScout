"use client"

import { useInfiniteQuery } from '@tanstack/react-query'
import type { Neuigkeiten } from '@/lib/urheberschaft/person'

async function lade(libraryId: string, vor: string | null): Promise<Neuigkeiten> {
  const query = vor ? `?vor=${encodeURIComponent(vor)}` : ''
  const res = await fetch(`/api/library/${encodeURIComponent(libraryId)}/neuigkeiten${query}`, { cache: 'no-store' })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()) as Neuigkeiten
}

/** „Was ist neu?“ seitenweise, juengste zuerst. */
export function useNeuigkeiten(libraryId: string) {
  return useInfiniteQuery({
    queryKey: ['neuigkeiten', libraryId],
    queryFn: ({ pageParam }) => lade(libraryId, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (seite) => seite.weiter,
  })
}
