'use client'

/**
 * @fileoverview Die eigene Instanz mit frischer Anmeldung je Anfrage.
 *
 * Clerks Sitzungs-Token gilt nur etwa eine Minute; der Browser erneuert ihn mit
 * einem Zeitgeber, den das Telefon im Hintergrund anhaelt. Kommt danach eine
 * Anfrage mit abgelaufenem Cookie, gilt sie auf dem Server als nicht angemeldet:
 * Bei einer nicht oeffentlichen Library antworten die Routen dann mit 404, obwohl
 * die Person angemeldet ist (Befund 22.12.2026, Prompt-Info an der Antwort).
 *
 * `getToken()` erneuert bei Bedarf. Der Token geht als `Authorization` mit, damit
 * die Anfrage nicht davon abhaengt, wann das Cookie nachgezogen wird. Nur fuer die
 * eigene Herkunft — nie an eine fremde Instanz.
 */

import { useMemo } from 'react'
import { SAME_ORIGIN_API, type InstanceApi } from '@ks/api-client'
import { useAuth, useAuthMode } from '@/lib/auth/client'

export function useAngemeldeteInstanz(): InstanceApi {
  const mode = useAuthMode()
  const { isSignedIn, getToken } = useAuth()
  const mitToken = mode === 'clerk' && isSignedIn === true

  return useMemo<InstanceApi>(() => {
    if (!mitToken) return SAME_ORIGIN_API
    return {
      ...SAME_ORIGIN_API,
      fetch: async (path, init) => {
        const token = await getToken()
        if (token === null) {
          // Die Sitzung ist wirklich zu Ende; was ohne Anmeldung geht, entscheidet die Route.
          console.warn('[useAngemeldeteInstanz] Kein Sitzungs-Token, Anfrage geht ohne Anmeldung', { path })
          return SAME_ORIGIN_API.fetch(path, init)
        }
        const headers = new Headers(init?.headers)
        headers.set('Authorization', `Bearer ${token}`)
        return SAME_ORIGIN_API.fetch(path, { ...init, headers })
      },
    }
  }, [mitToken, getToken])
}
