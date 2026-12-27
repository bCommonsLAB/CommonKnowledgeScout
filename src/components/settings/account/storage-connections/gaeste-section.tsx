"use client"

/** „Gäste in meinem Speicher“ (ADR 0017): Schalter, Ordner, Liste der Gast-Libraries. */

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button, Input, Label, Switch } from "@ks/ui"
import { rufe } from "@/components/einladung/anfrage"
import type { GastAktion, GastgeberAnsicht, GastgeberEinstellung } from "@/types/gast-library"
import type { StorageConnectionSummary } from "@/types/storage-connection"
import { GastOrdnerListe } from "./gast-ordner-liste"
import { GastZeileKarte } from "./gast-zeile"

const PFAD = "/api/account/gastgeber"
const SCHLUESSEL = ["gastgeber"]

export function GaesteSection({ connections }: { connections: StorageConnectionSummary[] }) {
  const cache = useQueryClient()
  const { data, error, refetch } = useQuery({ queryKey: SCHLUESSEL, queryFn: () => rufe<GastgeberAnsicht>(PFAD), retry: false, refetchOnWindowFocus: false })
  const uebernimm = (neu: GastgeberAnsicht) => cache.setQueryData(SCHLUESSEL, neu)
  const speichern = useMutation({ mutationFn: (e: GastgeberEinstellung) => rufe<GastgeberAnsicht>(PFAD, "POST", e), onSuccess: uebernimm })
  const aendern = useMutation({
    mutationFn: ({ id, aktion }: { id: string; aktion: GastAktion }) => rufe<GastgeberAnsicht>(`${PFAD}/gaeste/${encodeURIComponent(id)}`, "POST", { aktion }),
    onSuccess: uebernimm,
  })
  const ordner = useMutation({ mutationFn: (e: { person: string; ordner: string }) => rufe<GastgeberAnsicht>(`${PFAD}/personen`, "POST", e), onSuccess: uebernimm })
  return (
    <section id="gaeste" className="scroll-mt-20 space-y-4 rounded-lg border p-4 text-[15px]">
      <div className="space-y-1">
        <h4 className="text-base font-semibold">Gäste in meinem Speicher</h4>
        <p className="text-muted-foreground">
          Wer in einer deiner Libraries mitarbeitet, darf dann eine eigene Library in deinem Speicher anlegen, zum Beispiel für eine Schulung.
          Jede bekommt einen eigenen Ordner und kommt nur an diesen. Du wirst informiert.
        </p>
      </div>
      {error ? (
        <div className="flex flex-wrap items-center gap-3"><p className="text-destructive">{error.message}</p><Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>Noch einmal versuchen</Button></div>
      ) : !data ? <p className="text-muted-foreground">Lädt …</p> : (
        <>
          <Einstellung
            key={JSON.stringify(data.einstellung)} stand={data.einstellung} connections={connections.filter((c) => c.type === "nextcloud")}
            laeuft={speichern.isPending} fehler={speichern.error?.message ?? null} onSpeichern={(e) => speichern.mutate(e)}
          />
          {data.einstellung.an ? (
            <GastOrdnerListe
              gaesteOrdner={data.einstellung.ordner} personen={data.personen} laeuft={ordner.isPending} fehler={ordner.error?.message ?? null}
              onSpeichern={(person, name) => ordner.mutate({ person, ordner: name })}
            />
          ) : null}
          {aendern.error ? <p role="alert" className="text-destructive">{aendern.error.message}</p> : null}
          {data.gaeste.length > 0 ? (
            <ul className="space-y-3">
              {data.gaeste.map((g) => <GastZeileKarte key={g.libraryId} g={g} laeuft={aendern.isPending} onAktion={(aktion) => aendern.mutate({ id: g.libraryId, aktion })} />)}
            </ul>
          ) : data.einstellung.an ? <p className="text-muted-foreground">Noch keine Gäste.</p> : null}
        </>
      )}
    </section>
  )
}

interface EinstellungProps {
  stand: GastgeberEinstellung
  connections: StorageConnectionSummary[]
  laeuft: boolean
  fehler: string | null
  onSpeichern: (e: GastgeberEinstellung) => void
}

function Einstellung({ stand, connections, laeuft, fehler, onSpeichern }: EinstellungProps) {
  const [an, setAn] = useState(stand.an)
  const [verbindungId, setVerbindungId] = useState(stand.verbindungId ?? (connections.length === 1 ? connections[0].id : ""))
  const [ordner, setOrdner] = useState(stand.ordner || "/Gäste")
  const geaendert = an !== stand.an || (an && (verbindungId !== stand.verbindungId || ordner !== stand.ordner))
  if (connections.length === 0 && !stand.an) return <p>Dafür brauchst du eine Nextcloud-Verbindung. Mit OneDrive geht es noch nicht.</p>
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Switch id="gaeste-an" checked={an} onCheckedChange={setAn} />
        <Label htmlFor="gaeste-an" className="text-[15px]">Gäste erlauben</Label>
      </div>
      {an ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="gaeste-verbindung">Speicher</Label>
            <select id="gaeste-verbindung" className="h-10 rounded-md border bg-background px-2 text-[15px]" value={verbindungId} onChange={(e) => setVerbindungId(e.target.value)}>
              <option value="">Bitte wählen</option>
              {connections.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="gaeste-ordner">Ordner für die Gast-Libraries</Label>
            <Input id="gaeste-ordner" value={ordner} onChange={(e) => setOrdner(e.target.value)} />
            <p className="text-sm text-muted-foreground">Gibt es ihn noch nicht, wird er angelegt.</p>
          </div>
        </div>
      ) : stand.an ? <p className="text-muted-foreground">Es kommen dann keine neuen Gäste dazu. Wer schon Gast ist, bleibt es, bis du den Zugriff beendest.</p> : null}
      {fehler ? <p role="alert" className="text-destructive">{fehler}</p> : null}
      {geaendert ? (
        <Button type="button" disabled={laeuft || (an && (!verbindungId || !ordner.trim()))} onClick={() => onSpeichern({ an, verbindungId: verbindungId || null, ordner })}>
          {laeuft ? "Wird gespeichert …" : "Speichern"}
        </Button>
      ) : null}
    </div>
  )
}
