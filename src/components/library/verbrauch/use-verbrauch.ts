'use client'

/**
 * Daten der Verbrauchsseite: die Library (ueber das oeffentliche Kuerzel oder,
 * angemeldet, ueber ihre Kennung) und der Verbrauch eines Monats, gesamt oder
 * fuer die eigene Sitzung, sowie die Kosten des Aufbauens (Welle K7) und des
 * Aufbewahrens (Welle K6).
 */

import { useQuery } from '@tanstack/react-query'
import { useUser } from '@/lib/auth/client'
import { useAngemeldeteInstanz } from '@/hooks/use-angemeldete-instanz'
import { useSessionHeaders, type InstanceApi } from '@ks/api-client'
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

/** Oeffentliche Verbrauchsseite `/explore/<slug>/verbrauch`: die Library kommt ueber ihr Kuerzel. */
interface VerbrauchPerSlug {
  art: 'slug'
  slug: string
}

/**
 * Verbrauchsseite im Archiv `/library/verbrauch` (angemeldet): die aktive
 * Library ist schon bekannt — auch eine, die nicht oeffentlich ist und daher
 * kein Kuerzel hat (Owner 04.12.2026: „Verbrauch" fuer jede Library).
 */
interface VerbrauchPerLibrary {
  art: 'library'
  libraryId: string
  label: string
}

/** Woher die Verbrauchsseite ihre Library kennt. */
export type VerbrauchQuelle = VerbrauchPerSlug | VerbrauchPerLibrary

interface VerbrauchLibrary {
  id: string
  label: string
}

/**
 * Library zum Kuerzel. Eine nicht oeffentliche kennt die oeffentliche
 * Schnittstelle nicht (404/403); Owner und Co-Creators finden sie wie die
 * Startseite ueber `explore-by-slug` (Befund 22.12.2026: Der Link „Verbrauch
 * ansehen" der Startseite endete bei „Library nicht gefunden").
 */
async function libraryPerSlug(instanz: InstanceApi, slug: string, angemeldet: boolean): Promise<VerbrauchLibrary> {
  const kuerzel = encodeURIComponent(slug)
  let antwort = await instanz.fetch(`/api/public/libraries/${kuerzel}`, { cache: 'no-store' })
  if (angemeldet && (antwort.status === 404 || antwort.status === 403)) {
    antwort = await instanz.fetch(`/api/library/explore-by-slug/${kuerzel}`, { cache: 'no-store' })
  }
  return (await json<{ library: VerbrauchLibrary }>(antwort)).library
}

/** Die Library der Verbrauchsseite; von allen Reitern geteilt. */
export function useVerbrauchLibrary(quelle: VerbrauchQuelle) {
  const { isLoaded, isSignedIn } = useUser()
  const instanz = useAngemeldeteInstanz()
  const schluessel = quelle.art === 'slug' ? quelle.slug : quelle.libraryId
  return useQuery({
    queryKey: ['verbrauch', 'library', quelle.art, schluessel, isSignedIn === true],
    queryFn: async (): Promise<VerbrauchLibrary> => {
      if (quelle.art === 'library') return { id: quelle.libraryId, label: quelle.label }
      return libraryPerSlug(instanz, quelle.slug, isSignedIn === true)
    },
    enabled: isLoaded && schluessel !== '',
  })
}

export function useVerbrauch(quelle: VerbrauchQuelle, monat: string, sicht: VerbrauchSicht) {
  const { isLoaded, isSignedIn } = useUser()
  const sessionHeaders = useSessionHeaders(isSignedIn === true)
  const instanz = useAngemeldeteInstanz()
  const library = useVerbrauchLibrary(quelle)
  const libraryId = library.data?.id

  const verbrauch = useQuery({
    queryKey: ['verbrauch', libraryId, monat, sicht, isSignedIn === true],
    queryFn: async () =>
      json<VerbrauchAntwort>(
        await instanz.fetch(`/api/chat/${encodeURIComponent(libraryId ?? '')}/verbrauch?month=${monat}&scope=${sicht}`, { cache: 'no-store', headers: sessionHeaders }),
      ),
    enabled: isLoaded && libraryId !== undefined,
  })

  return { library, verbrauch }
}

/** Was das Aufbauen des Archivs gekostet hat — alle gemessenen Laeufe, nur Zahlen. */
export function useAufbauen(quelle: VerbrauchQuelle) {
  const { isLoaded, isSignedIn } = useUser()
  const instanz = useAngemeldeteInstanz()
  const library = useVerbrauchLibrary(quelle)
  const libraryId = library.data?.id

  const aufbauen = useQuery({
    queryKey: ['verbrauch', libraryId, 'aufbauen', isSignedIn === true],
    queryFn: async () =>
      json<AufbauenAntwort>(await instanz.fetch(`/api/chat/${encodeURIComponent(libraryId ?? '')}/verbrauch/aufbauen`, { cache: 'no-store' })),
    enabled: isLoaded && libraryId !== undefined,
  })

  return { library, aufbauen }
}

/** Was das Aufbewahren kostet: der Anteil dieser Library im laufenden Monat und die bekannten Monate des Jahres. */
export function useAufbewahren(quelle: VerbrauchQuelle) {
  const { isLoaded, isSignedIn } = useUser()
  const instanz = useAngemeldeteInstanz()
  const library = useVerbrauchLibrary(quelle)
  const libraryId = library.data?.id

  const aufbewahren = useQuery({
    queryKey: ['verbrauch', libraryId, 'aufbewahren', isSignedIn === true],
    queryFn: async () =>
      json<AufbewahrenAntwort>(await instanz.fetch(`/api/chat/${encodeURIComponent(libraryId ?? '')}/verbrauch/aufbewahren`, { cache: 'no-store' })),
    enabled: isLoaded && libraryId !== undefined,
  })

  return { library, aufbewahren }
}
