"use client"

/**
 * @fileoverview Was das Auftrags-Panel mit den Auftraegen der aktiven Library darf (Welle H4).
 *
 * Fragt nur die Faehigkeiten der Library (`LibraryFaehigkeiten`), nie den
 * Datenort. Fehlt das Feld, gilt alles (eigene Datenbank). Zwei Faelle:
 *
 * - `hierAusfuehren` (`auftraege`): Auftraege laufen in dieser Instanz;
 *   „Neu starten“ startet sie hier, Loeschen, Trace und Markdown gehen wie
 *   bisher nach Auftrags-ID.
 * - sonst: Die Auftraege laufen woanders (verbundene Library an einer
 *   Web-Instanz). Mit `auftraegeSteuern` reiht „Neu starten“ den Auftrag dort
 *   neu ein und „Abbrechen“ beendet ihn; beides ueber
 *   `POST /api/external/jobs/[jobId]/steuern` mit der Library. Loeschen,
 *   Trace und Markdown gehen nicht ueber die Leitung und sind ausgeblendet;
 *   ausser fuer Auftraege, die dieses Geraet selbst ausfuehrt (H4b-2): Die
 *   Liste markiert sie (`aufDiesemGeraet`), Trace und Loeschen gehen dann nach
 *   Auftrags-ID in der Datenbank dieses Geraets.
 */
import { useCallback } from "react"
import { useActiveLibrary } from "@ks/shell/react"

export type SteuerAktion = "abbrechen" | "neu-einreihen"

export interface AuftraegeSteuerung {
  hierAusfuehren: boolean
  darfSteuern: boolean
  /** Klartext fuer das Panel, wenn die Auftraege woanders laufen; sonst null. */
  hinweis: string | null
  /** Query-Zusatz fuer Detail-Abrufe (`?libraryId=…`), wenn die Auftraege woanders liegen. */
  libraryQuery: string
  steuern: (jobId: string, aktion: SteuerAktion) => Promise<void>
}

export function useAuftraegeSteuerung(): AuftraegeSteuerung {
  const library = useActiveLibrary()
  const f = library?.faehigkeiten
  const hierAusfuehren = f ? f.auftraege : true
  const darfSteuern = f ? f.auftraegeSteuern : true
  const libraryId = library?.id ?? ""

  const steuern = useCallback(async (jobId: string, aktion: SteuerAktion): Promise<void> => {
    if (!libraryId) throw new Error("Keine aktive Library: Auftrag kann nicht gesteuert werden.")
    const res = await fetch(`/api/external/jobs/${encodeURIComponent(jobId)}/steuern`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ libraryId, aktion }),
    })
    if (!res.ok) {
      const json = (await res.json().catch(() => null)) as { error?: unknown } | null
      throw new Error(typeof json?.error === "string" ? json.error : `${res.status} ${res.statusText}`)
    }
  }, [libraryId])

  const hinweis = hierAusfuehren
    ? null
    : darfSteuern
      ? "Diese Aufträge laufen an der Web-Instanz oder, bei Transkriptionen (Audio, Video, PDF, Office) mit den Dateien dieses Rechners, auf diesem Gerät. Du kannst sie ansehen, abbrechen und neu einreihen; Trace und Löschen gehen für Aufträge dieses Geräts, für die der Web-Instanz nur in deren Browser."
      : "Diese Aufträge liegen an der Web-Instanz und laufen dort. Du kannst sie ansehen; abbrechen und neu einreihen dürfen Besitzerin und Co-Creators."

  return {
    hierAusfuehren,
    darfSteuern,
    hinweis,
    libraryQuery: hierAusfuehren || !libraryId ? "" : `libraryId=${encodeURIComponent(libraryId)}`,
    steuern,
  }
}
