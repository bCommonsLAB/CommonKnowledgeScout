/**
 * Zugriffsprotokoll des Explorers — ohne React, damit pruefbar.
 *
 * Warum `instanz.fetch` mit roher Response statt `apiGet`: `apiGet` wirft bei
 * jedem Nicht-OK-Response (bewusst, siehe `no-silent-fallbacks.md`). Dieses
 * Protokoll BRAUCHT aber die Status-Codes — 429 heisst „zu viele Anfragen",
 * und die Antwort traegt eine eigene Meldung. Ein geworfener Fehler
 * verschluckt genau diese Unterscheidung.
 */

import type { InstanceApi } from '@ks/api-client'
import type { ExplorerAccessStatus } from './types'

/**
 * Fragt, ob der Betrachter die Library sehen darf.
 *
 * Gibt den Ablehnungsgrund als Ergebnis zurueck statt zu werfen — die
 * Ablehnung IST hier die Antwort, kein Fehlerfall. Nur ein Netzwerkabbruch
 * ist einer, und auch der wird benannt statt verschluckt.
 *
 * `fuer: 'tuerschild'` fragt nach den geschuetzten Abschnitten einer Website:
 * Dort reicht es nicht, dass die Library oeffentlich ist.
 */
export async function fetchAccessStatus(libraryId: string, instanz: InstanceApi, fuer?: 'tuerschild'): Promise<ExplorerAccessStatus> {
  try {
    const response = await instanz.fetch(`/api/libraries/${libraryId}/access-check${fuer ? `?fuer=${fuer}` : ''}`, {
      cache: 'no-store',
    })

    if (response.ok) {
      return await response.json()
    }

    const errorData = await response.json().catch(() => ({}))

    if (response.status === 429) {
      return {
        hasAccess: false,
        requiresAuth: true,
        message: errorData.message || 'Zu viele Anfragen. Bitte warten Sie einen Moment.',
        rateLimited: true,
      }
    }

    return {
      hasAccess: false,
      requiresAuth: true,
      message: errorData.error || 'Fehler beim Prüfen des Zugriffs',
    }
  } catch (err) {
    console.error('[ExplorerRoot] Fehler beim Prüfen des Zugriffs:', err)
    return {
      hasAccess: false,
      requiresAuth: true,
      message: 'Fehler beim Prüfen des Zugriffs',
    }
  }
}

/**
 * Stellt eine Zugriffsanfrage. Wirft bei Misserfolg — anders als oben ist das
 * hier ein echter Fehlschlag einer Nutzeraktion und gehoert dem Aufrufer
 * gemeldet.
 */
export async function postAccessRequest(libraryId: string, instanz: InstanceApi): Promise<ExplorerAccessStatus> {
  const response = await instanz.fetch(`/api/libraries/${libraryId}/access-request`, {
    method: 'POST',
  })

  const data = await response.json()

  if (!response.ok) {
    throw new Error(data.error || 'Fehler beim Erstellen der Zugriffsanfrage')
  }

  return {
    hasAccess: false,
    status: 'pending',
    requiresAuth: true,
    message: 'Ihre Anfrage wurde erfolgreich erstellt und wird bearbeitet',
  }
}

/** Ergebnis der Passwort-Eingabe eines Besuchers. */
export type ZugangErgebnis =
  | { art: 'offen' }
  | { art: 'falsch' }
  | { art: 'warten'; sekunden: number }
  | { art: 'kein_passwort' }
  | { art: 'fehler' }

/** Schickt das Besucher-Passwort; bei Erfolg setzt der Server das Zugangs-Cookie. */
export async function postZugang(slug: string, password: string, instanz: InstanceApi): Promise<ZugangErgebnis> {
  try {
    const response = await instanz.fetch(`/api/public/libraries/${encodeURIComponent(slug)}/zugang`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    })
    if (response.ok) return { art: 'offen' }
    if (response.status === 401) return { art: 'falsch' }
    if (response.status === 409) return { art: 'kein_passwort' }
    if (response.status === 429) {
      const sekunden = Number(response.headers.get('Retry-After'))
      return { art: 'warten', sekunden: Number.isFinite(sekunden) && sekunden > 0 ? sekunden : 600 }
    }
    console.error('[ExplorerRoot] Passwort-Pruefung antwortet mit Status', response.status)
    return { art: 'fehler' }
  } catch (err) {
    console.error('[ExplorerRoot] Passwort-Pruefung fehlgeschlagen:', err)
    return { art: 'fehler' }
  }
}
