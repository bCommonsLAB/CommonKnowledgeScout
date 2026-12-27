"use client"

/** „Wo sollen deine Dateien liegen?“: als Gast bei jemandem oder im eigenen Speicher (ADR 0017). */

import { useEffect } from "react"
import { Loader2 } from "lucide-react"
import { useQuery } from "@tanstack/react-query"
import { Button, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@ks/ui"
import { rufe } from "@/components/einladung/anfrage"
import type { GastgeberAngebot } from "@/types/gast-library"

/** Name im Satz; ohne Namen hilft der gemeinsame Raum. */
export const gastgeberName = (g: GastgeberAngebot): string => g.name ?? `der Leitung von „${g.raum}“`

interface KarteProps {
  titel: string
  passt: string
  zeilen: Array<[string, string]>
  knopf: string
  onWaehlen: () => void
}

function Karte({ titel, passt, zeilen, knopf, onWaehlen }: KarteProps) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border p-4">
      <h3 className="text-base font-semibold">{titel}</h3>
      <p className="text-[15px] text-muted-foreground">{passt}</p>
      <dl className="flex-1 space-y-2 text-[15px]">
        {zeilen.map(([was, wie]) => (
          <div key={was}><dt className="text-muted-foreground">{was}</dt><dd>{wie}</dd></div>
        ))}
      </dl>
      <Button type="button" className="h-auto min-h-10 whitespace-normal" onClick={onWaehlen}>{knopf}</Button>
    </section>
  )
}

interface Props {
  onEigen: () => void
  onGast: (gastgeber: GastgeberAngebot) => void
  onAbbrechen: () => void
}

export function SpeicherWahl({ onEigen, onGast, onAbbrechen }: Props) {
  const { data, error, refetch, isFetching } = useQuery({
    queryKey: ["gast-angebote"], queryFn: () => rufe<GastgeberAngebot[]>("/api/account/gast-libraries"), retry: false, refetchOnWindowFocus: false, gcTime: 0,
  })
  // Niemand nimmt Gaeste auf: Dann gibt es nichts zu waehlen.
  const nurEigen = data?.length === 0
  useEffect(() => { if (nurEigen) onEigen() }, [nurEigen, onEigen])

  return (
    <>
      <DialogHeader>
        <DialogTitle>Neue Library: Wo sollen deine Dateien liegen?</DialogTitle>
        <DialogDescription>Die Library gehört immer dir. Du entscheidest nur, wo die Dateien gespeichert werden.</DialogDescription>
      </DialogHeader>
      {error ? (
        <div className="space-y-3 text-[15px]">
          <p>Wir konnten nicht nachsehen, ob du bei jemandem Gast sein kannst.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={isFetching} onClick={() => void refetch()}>Noch einmal versuchen</Button>
            <Button type="button" onClick={onEigen}>Weiter mit eigenem Speicher</Button>
          </div>
        </div>
      ) : !data || nurEigen ? (
        <p className="flex items-center gap-2 text-[15px] text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Einen Moment …</p>
      ) : (
        <div className="grid max-h-[60vh] gap-4 overflow-y-auto pr-1 sm:grid-cols-2">
          {data.map((g) => (
            <Karte
              key={g.kennung} titel={`Als Gast bei ${gastgeberName(g)}`} passt="Zum Ausprobieren oder für eine Schulung"
              zeilen={[
                ["Du brauchst", "nichts weiter"],
                ["Die Dateien liegen", `im Speicher von ${gastgeberName(g)}, in einem eigenen Ordner`],
                ["Wer erfährt davon?", `${g.name ?? "Diese Person"} wird informiert`],
              ]}
              knopf="Als Gast anlegen" onWaehlen={() => onGast(g)}
            />
          ))}
          <Karte
            titel="Mit eigenem Speicher" passt="Für alles, was bleiben soll"
            zeilen={[
              ["Du brauchst", "einen eigenen Speicher, zum Beispiel Nextcloud oder OneDrive"],
              ["Die Dateien liegen", "in deinem Speicher"],
              ["Wer erfährt davon?", "niemand"],
            ]}
            knopf="Mit eigenem Speicher anlegen" onWaehlen={onEigen}
          />
        </div>
      )}
      <DialogFooter><Button type="button" variant="ghost" onClick={onAbbrechen}>Abbrechen</Button></DialogFooter>
    </>
  )
}
