"use client"

/**
 * Knopf „Zugang anfragen" auf dem Tuerschild (BR8, Owner-Entscheid
 * 22.12.2026, Punkt 6): fuer angemeldete Personen, die nicht teilnehmen.
 *
 * Nutzt den bestehenden Ablauf (`access-check`, `access-request` ueber
 * `fetchAccessStatus`/`postAccessRequest` des Explorers) — keine neue Route.
 * Ist schon eine Anfrage offen, steht dort „Anfrage gestellt". Fehler werden
 * angezeigt, nicht verschluckt.
 */

import * as React from "react"
import { Button } from "@ks/ui"
import { useTranslation } from "@ks/i18n/react"
import { SAME_ORIGIN_API } from "@ks/api-client"
import { fetchAccessStatus, postAccessRequest } from "@ks/module-explorer/react"
import type { ExplorerAccessStatus } from "@ks/module-explorer/react"

type Zustand =
  | { art: "laedt" }
  | { art: "anfragbar"; sendet: boolean; fehler?: string }
  | { art: "gestellt" }
  | { art: "zugang" }
  | { art: "fehler"; meldung: string }

/** Rein, damit pruefbar: Antwort von `access-check` → Anzeige. */
export function zustandAusStatus(status: ExplorerAccessStatus): Zustand {
  if (status.hasAccess) return { art: "zugang" }
  if (status.status === "pending") return { art: "gestellt" }
  if (status.rateLimited) return { art: "fehler", meldung: status.message ?? "Zu viele Anfragen" }
  // `approved` ohne Zugang kann nur ein veralteter Stand sein; `rejected` darf neu anfragen
  if (status.status === "approved") return { art: "zugang" }
  return { art: "anfragbar", sendet: false }
}

export function ZugriffAnfragenKnopf({ libraryId }: { libraryId: string }) {
  const { t } = useTranslation()
  const [zustand, setZustand] = React.useState<Zustand>({ art: "laedt" })

  React.useEffect(() => {
    let abgebrochen = false
    void fetchAccessStatus(libraryId, SAME_ORIGIN_API, "tuerschild").then((status) => {
      if (!abgebrochen) setZustand(zustandAusStatus(status))
    })
    return () => {
      abgebrochen = true
    }
  }, [libraryId])

  const anfragen = React.useCallback(async () => {
    setZustand({ art: "anfragbar", sendet: true })
    try {
      await postAccessRequest(libraryId, SAME_ORIGIN_API)
      setZustand({ art: "gestellt" })
    } catch (err) {
      const meldung = err instanceof Error ? err.message : String(err)
      console.error("[ZugriffAnfragenKnopf] Anfrage fehlgeschlagen:", meldung)
      setZustand({ art: "anfragbar", sendet: false, fehler: meldung })
    }
  }, [libraryId])

  switch (zustand.art) {
    case "laedt":
      return null
    case "zugang":
      // Zugang ist da, die Seite zeigt aber noch die Link-Sicht: neu laden hilft
      return <p className="text-sm">{t("explore.zugangNeuLaden")}</p>
    case "gestellt":
      return (
        <Button size="sm" disabled>
          {t("explore.anfrageGestellt")}
        </Button>
      )
    case "fehler":
      return <p className="text-sm text-destructive">{zustand.meldung}</p>
    case "anfragbar":
      return (
        <div className="flex flex-col items-center gap-2">
          <Button size="sm" onClick={() => void anfragen()} disabled={zustand.sendet}>
            {t("explore.zugriffAnfragen")}
          </Button>
          {zustand.fehler ? <p className="text-sm text-destructive">{zustand.fehler}</p> : null}
        </div>
      )
  }
}
