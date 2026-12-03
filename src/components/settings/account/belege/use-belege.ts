"use client"

/**
 * Server-Zustand der Konto-Seite „Belege" (Welle K6). Spricht nur mit
 * `/api/admin/belege/**`; die Routen prüfen den Admin selbst. Nach jeder
 * Änderung werden Belege und Kosten-Sichten neu geladen — die Verteilung wird
 * beim Lesen gerechnet.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { BelegEingabe } from "@/lib/belege/beleg-schema"
import type { BelegeAntwort, Kostenbeleg } from "@/types/kostenbeleg"
import { lesen } from "../kosten/use-kosten"

const BASE = "/api/admin/belege"
const JSON_KOPF = { "Content-Type": "application/json" }

export function useBelege(monat: string) {
  const q = useQuery({
    queryKey: ["admin-belege", monat],
    queryFn: async () => lesen<BelegeAntwort>(await fetch(`${BASE}?month=${encodeURIComponent(monat)}`)),
    retry: false,
  })
  return { daten: q.data ?? null, laedt: q.isPending, fehler: q.isError ? (q.error instanceof Error ? q.error.message : String(q.error)) : null }
}

export function useBelegAktionen() {
  const client = useQueryClient()
  const neuLaden = async (): Promise<void> => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["admin-belege"] }),
      client.invalidateQueries({ queryKey: ["admin-kosten"] }),
      client.invalidateQueries({ queryKey: ["admin-kosten-library"] }),
    ])
  }
  const speichern = useMutation({
    /** `id: null` legt an, sonst wird der Beleg ersetzt. */
    mutationFn: async ({ id, eingabe }: { id: string | null; eingabe: BelegEingabe }) =>
      lesen<{ beleg: Kostenbeleg }>(await fetch(id === null ? BASE : `${BASE}/${encodeURIComponent(id)}`, { method: id === null ? "POST" : "PATCH", headers: JSON_KOPF, body: JSON.stringify(eingabe) })),
    onSuccess: neuLaden,
  })
  const loeschen = useMutation({
    mutationFn: async (id: string) => lesen<{ geloescht: boolean }>(await fetch(`${BASE}/${encodeURIComponent(id)}`, { method: "DELETE" })),
    onSuccess: neuLaden,
    onError: (error) => console.error("[useBelegAktionen] Löschen gescheitert:", error),
  })
  return { speichern, loeschen }
}
