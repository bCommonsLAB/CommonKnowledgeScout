"use client"

/**
 * @fileoverview Oeffnen einer verbundenen Library aus der Oberflaeche (Welle H2).
 *
 * Ruft die lokale Route, laedt danach die Library-Liste neu (die Library
 * steht dann darin, gekennzeichnet ueber `faehigkeiten`) und gibt Klartext
 * zurueck, wenn es nicht geht.
 */
import type { ClientLibrary } from "@ks/contracts"
import type { OeffnenAntwort } from "@/lib/verbindung/verbundene-library-oeffnen"

export type { OeffnenAntwort }

function istAntwort(roh: unknown): roh is OeffnenAntwort {
  return roh !== null && typeof roh === "object" && typeof (roh as { status?: unknown }).status === "string"
}

/** Oeffnet bzw. prueft die Library an der Web-Instanz. */
export async function verbundeneLibraryOeffnen(libraryId: string): Promise<OeffnenAntwort> {
  const res = await fetch(`/api/verbindung/libraries/${encodeURIComponent(libraryId)}`, { method: "POST", cache: "no-store" })
  const roh: unknown = await res.json().catch(() => null)
  if (istAntwort(roh)) return roh
  return { status: "fehler", meldung: `Die App hat das Öffnen nicht beantwortet (Status ${res.status}).` }
}

/** Library-Liste dieser App neu laden (eigene und geoeffnete verbundene). */
export async function librariesNeuLaden(): Promise<ClientLibrary[]> {
  const res = await fetch("/api/libraries", { cache: "no-store" })
  if (!res.ok) throw new Error(`Bibliotheken ließen sich nicht neu laden (Status ${res.status}).`)
  const roh: unknown = await res.json()
  if (!Array.isArray(roh)) throw new Error("Antwort auf die Bibliotheksliste hat eine unbekannte Form.")
  return roh as ClientLibrary[]
}

/** Antwort auf „Ordner wählen“ (Welle H3b): wie Oeffnen oder abgebrochen. */
export type OrdnerAntwort = OeffnenAntwort | { status: "abgebrochen"; meldung: string }

/** Ordner-Dialog der App, danach Oeffnen mit Kennungspruefung. */
export async function helferOrdnerWaehlen(libraryId: string): Promise<OrdnerAntwort> {
  const res = await fetch(`/api/verbindung/libraries/${encodeURIComponent(libraryId)}/ordner`, { method: "POST", cache: "no-store" })
  const roh: unknown = await res.json().catch(() => null)
  if (istAntwort(roh)) return roh
  return { status: "fehler", meldung: `Die App hat die Ordnerwahl nicht beantwortet (Status ${res.status}).` }
}
