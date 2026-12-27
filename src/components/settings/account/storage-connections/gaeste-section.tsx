"use client"

/** „Gäste in meinem Speicher“ (ADR 0017): Gäste mit eigenem Speicherort, darunter ihre Libraries. */

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { UserPlus } from "lucide-react"
import { Button } from "@ks/ui"
import { rufe } from "@/components/einladung/anfrage"
import type { GastAktion, GastgeberAnsicht, GastPlatzZeile } from "@/types/gast-library"
import type { StorageConnectionSummary } from "@/types/storage-connection"
import { GastPlatzDialog } from "./gast-platz-dialog"
import { GastPlatzKarte } from "./gast-platz-karte"
import { GastZeileKarte } from "./gast-zeile"

const PFAD = "/api/account/gastgeber"
const SCHLUESSEL = ["gastgeber"]

export function GaesteSection({ connections }: { connections: StorageConnectionSummary[] }) {
  const cache = useQueryClient()
  const { data, error, refetch } = useQuery({ queryKey: SCHLUESSEL, queryFn: () => rufe<GastgeberAnsicht>(PFAD), retry: false, refetchOnWindowFocus: false })
  const uebernimm = (neu: GastgeberAnsicht) => cache.setQueryData(SCHLUESSEL, neu)
  const aendern = useMutation({
    mutationFn: ({ id, aktion }: { id: string; aktion: GastAktion }) => rufe<GastgeberAnsicht>(`${PFAD}/gaeste/${encodeURIComponent(id)}`, "POST", { aktion }),
    onSuccess: uebernimm,
  })
  const entfernen = useMutation({ mutationFn: (id: string) => rufe<GastgeberAnsicht>(`${PFAD}/plaetze/${encodeURIComponent(id)}`, "DELETE"), onSuccess: uebernimm })
  /** `neu`: Gast hinzufuegen; sonst der Gast, dessen Ordner sich aendert. */
  const [dialog, setDialog] = useState<null | "neu" | GastPlatzZeile>(null)
  const speicher = connections.filter((c) => c.type === "nextcloud")
  const fehler = aendern.error ?? entfernen.error

  return (
    <section id="gaeste" className="scroll-mt-20 space-y-4 rounded-lg border p-4 text-[15px]">
      <div className="space-y-1">
        <h4 className="text-base font-semibold">Gäste in meinem Speicher</h4>
        <p className="text-muted-foreground">
          Ein Gast darf eigene Libraries in deinem Speicher anlegen, zum Beispiel für eine Schulung. Du wählst für jeden Gast den Ordner.
          In KnowledgeScout kommt er nur an seine Libraries darin. Du wirst informiert, wenn er etwas anlegt.
        </p>
      </div>
      {error ? (
        <div className="flex flex-wrap items-center gap-3"><p className="text-destructive">{error.message}</p><Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>Noch einmal versuchen</Button></div>
      ) : !data ? <p className="text-muted-foreground">Lädt …</p> : (
        <>
          {data.plaetze.length > 0 ? (
            <ul className="space-y-3">
              {data.plaetze.map((p) => <GastPlatzKarte key={p.id} p={p} laeuft={entfernen.isPending} onAendern={() => setDialog(p)} onEntfernen={() => entfernen.mutate(p.id)} />)}
            </ul>
          ) : <p className="text-muted-foreground">Noch keine Gäste.</p>}
          {speicher.length === 0 ? <p>Dafür brauchst du eine Nextcloud-Verbindung. Mit OneDrive geht es noch nicht.</p>
            : data.waehlbar.length > 0 ? <Button type="button" onClick={() => setDialog("neu")}><UserPlus className="mr-2 h-4 w-4" aria-hidden />Gast hinzufügen</Button>
            : <p className="text-muted-foreground">Gast werden kann, wer in einer deiner Libraries mitarbeitet. Lade die Person zuerst dort ein.</p>}
          {fehler ? <p role="alert" className="text-destructive">{fehler.message}</p> : null}
          {data.gaeste.length > 0 ? (
            <div className="space-y-3">
              <h5 className="font-medium">Libraries deiner Gäste</h5>
              <ul className="space-y-3">
                {data.gaeste.map((g) => <GastZeileKarte key={g.libraryId} g={g} laeuft={aendern.isPending} onAktion={(aktion) => aendern.mutate({ id: g.libraryId, aktion })} />)}
              </ul>
            </div>
          ) : null}
          {dialog ? (
            <GastPlatzDialog
              platz={dialog === "neu" ? null : dialog} waehlbar={data.waehlbar} speicher={speicher}
              onGespeichert={(neu) => { uebernimm(neu); setDialog(null) }} onSchliessen={() => setDialog(null)}
            />
          ) : null}
        </>
      )}
    </section>
  )
}
