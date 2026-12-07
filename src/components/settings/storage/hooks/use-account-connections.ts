"use client"

/**
 * Speicher-Verbindungen des Kontos fuer die Quellen-Wahl einer Library
 * (Archive · 1 Quelle). Liest nur Zusammenfassungen ohne Geheimnisse.
 *
 * Ohne mehrere Nutzer (Desktop, Welle O3) gibt es keine Zugaenge am Konto
 * (Plan `library-lebenszyklus` §11.2, `storage_connections` „nein“): Die Liste
 * ist dann ausdruecklich leer und wird nicht abgefragt; `kontoVerbindungen`
 * sagt der Oberflaeche, dass sie nur den lokalen Ordner anbieten soll.
 */

import { useCallback, useEffect, useState } from "react"
import { useAuthCapabilities } from "@/lib/auth/client"
import type { StorageConnectionSummary } from "@/types/storage-connection"

export function useAccountConnections() {
  const { multipleUsers: kontoVerbindungen } = useAuthCapabilities()
  const [connections, setConnections] = useState<StorageConnectionSummary[] | null>(kontoVerbindungen ? null : [])
  const [connectionsError, setConnectionsError] = useState<string | null>(null)

  const reloadConnections = useCallback(async () => {
    if (!kontoVerbindungen) return
    try {
      const response = await fetch("/api/account/storage-connections")
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const data = (await response.json()) as { connections: StorageConnectionSummary[] }
      setConnections(data.connections)
      setConnectionsError(null)
    } catch (error) {
      console.error("[StorageForm] Speicher-Verbindungen konnten nicht geladen werden:", error)
      setConnectionsError(error instanceof Error ? error.message : String(error))
      setConnections([])
    }
  }, [kontoVerbindungen])

  useEffect(() => {
    void reloadConnections()
  }, [reloadConnections])

  return { connections, connectionsError, reloadConnections, kontoVerbindungen }
}
