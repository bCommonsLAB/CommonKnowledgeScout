"use client"

/** Hinweis in „Quelle“: Diese Library liegt im Speicher einer anderen Person (ADR 0017). */

import { useQuery } from "@tanstack/react-query"
import { Alert, AlertDescription, AlertTitle } from "@ks/ui"
import { rufe } from "@/components/einladung/anfrage"
import type { GastHinweis as Hinweis } from "@/types/gast-library"

export function GastHinweis({ libraryId }: { libraryId: string }) {
  const { data, error } = useQuery({
    queryKey: ["gast-hinweis", libraryId], retry: false, refetchOnWindowFocus: false,
    queryFn: () => rufe<{ hinweis: Hinweis | null }>(`/api/libraries/${encodeURIComponent(libraryId)}/gast`),
  })
  if (error) return <p className="text-sm text-destructive">Wir konnten nicht nachsehen, bei wem die Dateien liegen: {error.message}</p>
  const h = data?.hinweis
  if (!h) return null
  const person = h.gastgeber ?? "einer anderen Person"
  return (
    <Alert variant={h.beendetAm ? "destructive" : "default"}>
      <AlertTitle>{h.beendetAm ? "Der Zugang zu den Dateien wurde beendet" : `Gast im Speicher von ${person}`}</AlertTitle>
      <AlertDescription className="text-[15px]">
        {h.beendetAm
          ? `Die Dateien liegen im Speicher von ${person} und sind nicht gelöscht. Du kommst hier aber nicht mehr an sie heran. Bitte sprecht miteinander.`
          : `Die Library gehört dir, die Dateien liegen im Speicher von ${person}, in einem eigenen Ordner. Diesen Ordner kannst du hier nicht ändern.`}
      </AlertDescription>
    </Alert>
  )
}
