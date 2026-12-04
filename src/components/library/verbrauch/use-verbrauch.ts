'use client'

/**
 * Daten der Verbrauchsseite: die Library zum Slug (oeffentliche Angaben) und
 * der Verbrauch eines Monats, gesamt oder fuer die eigene Sitzung, sowie die
 * Kosten des Aufbauens (Welle K7) und des Aufbewahrens (Welle K6).
 */

import { useQuery } from '@tanstack/react-query'
import { useUser } from '@/lib/auth/client'
import { SAME_ORIGIN_API, useSessionHeaders } from '@ks/api-client'
import type { AufbauenAntwort } from '@/lib/verbrauch/oeffentlich-aufbauen'
import type { AufbewahrenAntwort } from '@/lib/verbrauch/oeffentlich-aufbewahren'
import type { VerbrauchAuswertung } from '@/lib/verbrauch/rechnen'

export type VerbrauchSicht = 'all' | 'session'

export interface VerbrauchAntwort extends VerbrauchAuswertung {
  month: string
  scope: VerbrauchSicht
  kostenVerfuegbar: boolean
  whPro1000Tokens: number
  abgeschnitten: boolean
}

export async function json<T>(res: Response): Promise<T> {
  // Kommt statt JSON eine HTML-Seite (z. B. 404 des Routenschutzes), zaehlt der Status — nicht der Parserfehler.
  const body = (await res.json().catch(() => {
    throw new Error(`HTTP ${res.status}`)
  })) as T & { error?: unknown }
  if (!res.ok) throw new Error(typeof body.error === 'string' ? body.error : `HTTP ${res.status}`)
  return body
}

/** Die Library zum Slug (oeffentliche Angaben); von allen Reitern geteilt. */
export function useVerbrauchLibrary(slug: string) {
  return useQuery({
    queryKey: ['verbrauch', 'library', slug],
    queryFn: async () => (await json<{ library: { id: string; label: string } }>(await SAME_ORIGIN_API.fetch(`/api/public/libraries/${encodeURIComponent(slug)}`, { cache: 'no-store' }))).library,
    enabled: slug !== '',
  })
}

export function useVerbrauch(slug: string, monat: string, sicht: VerbrauchSicht) {
  const { isLoaded, isSignedIn } = useUser()
  const sessionHeaders = useSessionHeaders(isSignedIn === true)
  const library = useVerbrauchLibrary(slug)
  const libraryId = library.data?.id

  const verbrauch = useQuery({
    queryKey: ['verbrauch', libraryId, monat, sicht, isSignedIn === true],
    queryFn: async () =>
      json<VerbrauchAntwort>(
        await SAME_ORIGIN_API.fetch(`/api/chat/${encodeURIComponent(libraryId ?? '')}/verbrauch?month=${monat}&scope=${sicht}`, { cache: 'no-store', headers: sessionHeaders }),
      ),
    enabled: isLoaded && libraryId !== undefined,
  })

  return { library, verbrauch }
}

/** Was das Aufbauen des Archivs gekostet hat — alle gemessenen Laeufe, nur Zahlen. */
export function useAufbauen(slug: string) {
  const { isLoaded, isSignedIn } = useUser()
  const library = useVerbrauchLibrary(slug)
  const libraryId = library.data?.id

  const aufbauen = useQuery({
    queryKey: ['verbrauch', libraryId, 'aufbauen', isSignedIn === true],
    queryFn: async () =>
      json<AufbauenAntwort>(await SAME_ORIGIN_API.fetch(`/api/chat/${encodeURIComponent(libraryId ?? '')}/verbrauch/aufbauen`, { cache: 'no-store' })),
    enabled: isLoaded && libraryId !== undefined,
  })

  return { library, aufbauen }
}

/** Was das Aufbewahren kostet: der Anteil dieser Library im laufenden Monat und die bekannten Monate des Jahres. */
export function useAufbewahren(slug: string) {
  const { isLoaded, isSignedIn } = useUser()
  const library = useVerbrauchLibrary(slug)
  const libraryId = library.data?.id

  const aufbewahren = useQuery({
    queryKey: ['verbrauch', libraryId, 'aufbewahren', isSignedIn === true],
    queryFn: async () =>
      json<AufbewahrenAntwort>(await SAME_ORIGIN_API.fetch(`/api/chat/${encodeURIComponent(libraryId ?? '')}/verbrauch/aufbewahren`, { cache: 'no-store' })),
    enabled: isLoaded && libraryId !== undefined,
  })

  return { library, aufbewahren }
}
