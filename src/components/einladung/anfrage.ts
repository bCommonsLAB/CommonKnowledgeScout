/** Aufruf der Einladungs-Routen; Ablehnungen kommen mit dem Klartext des Servers. */

import type { EinladungsVorschau } from '@/types/library-einladung'

export class AnfrageFehler extends Error {
  constructor(message: string, readonly status: number, /** Neuer Kreis, wenn er sich geaendert hat. */ readonly vorschau?: EinladungsVorschau) {
    super(message)
    this.name = 'AnfrageFehler'
  }
}

export async function rufe<T>(url: string, methode: 'GET' | 'POST' | 'DELETE' = 'GET', body?: object): Promise<T> {
  const res = await fetch(url, {
    method: methode,
    cache: 'no-store',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  const daten = (await res.json().catch(() => null)) as (T & { error?: unknown; vorschau?: EinladungsVorschau }) | null
  if (!res.ok || !daten) {
    throw new AnfrageFehler(typeof daten?.error === 'string' ? daten.error : `HTTP ${res.status}`, res.status, daten?.vorschau)
  }
  return daten
}

export const einladungsPfad = (libraryId: string, rest = ''): string => `/api/libraries/${encodeURIComponent(libraryId)}/invites${rest}`
