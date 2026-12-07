"use client"

/**
 * @fileoverview Bibliotheken auf diesem Geraet und an der Web-Instanz, getrennt (Welle O4).
 *
 * Wird erst nachgeladen, wenn eine Verbindung besteht. Die verbundenen
 * Bibliotheken tragen das Kennzeichen „verbunden“; Oeffnen kommt mit Welle
 * H2 und ist bis dahin gesperrt, mit Klartext statt eines halben Zustands.
 * Faellt die Verbindung weg (widerrufen, nicht erreichbar), verschwindet die
 * Liste und die Meldung sagt, warum.
 */

import { useCallback, useEffect, useState } from "react"
import { Badge, Button } from "@ks/ui"
import { useLibraries } from "@ks/shell/react"
import { fehlerText, type VerbundeneLibrariesAntwort, type VerbundeneLibrary } from "./verbindung-typen"

const ROLLE = { owner: "eigene", "co-creator": "mitgestalten", reader: "lesen" } as const

const OEFFNEN_GESPERRT =
  "Verbundene Bibliotheken lassen sich in dieser Fassung noch nicht öffnen. Das kommt mit dem nächsten Ausbau. " +
  "Bis dahin arbeitest du mit ihnen in der Web-Instanz im Browser."

function istAntwort(roh: unknown): roh is VerbundeneLibrariesAntwort {
  return roh !== null && typeof roh === "object" && typeof (roh as { status?: unknown }).status === "string"
}

export function VerbundeneLibrariesListe() {
  const lokale = useLibraries()
  const [antwort, setAntwort] = useState<VerbundeneLibrariesAntwort | null>(null)
  const [laedt, setLaedt] = useState(false)
  const [hinweis, setHinweis] = useState<string | null>(null)

  const laden = useCallback(async () => {
    setLaedt(true)
    try {
      const res = await fetch("/api/verbindung/libraries", { cache: "no-store" })
      const roh: unknown = await res.json().catch(() => null)
      setAntwort(istAntwort(roh) ? roh : { status: "fehler", meldung: await fehlerText(res) })
    } catch (e) {
      setAntwort({ status: "fehler", meldung: e instanceof Error ? e.message : String(e) })
    } finally {
      setLaedt(false)
    }
  }, [])

  useEffect(() => {
    void laden()
  }, [laden])

  const verbundene: VerbundeneLibrary[] = antwort?.status === "ok" ? antwort.libraries : []

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="rounded-lg border p-4 space-y-2">
        <h4 className="text-sm font-medium">Auf diesem Gerät</h4>
        {lokale.length === 0 && <p className="text-sm text-muted-foreground">Noch keine Bibliothek auf diesem Gerät.</p>}
        <ul className="space-y-1">
          {lokale.map((lib) => (
            <li key={lib.id} className="text-sm break-words">{lib.label}</li>
          ))}
        </ul>
      </section>

      <section className="rounded-lg border p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-medium">An der Web-Instanz</h4>
          <Button variant="ghost" size="sm" onClick={() => void laden()} disabled={laedt}>Neu laden</Button>
        </div>
        {antwort === null && <p className="text-sm text-muted-foreground">Wird geladen…</p>}
        {antwort !== null && antwort.status !== "ok" && <p className="text-sm text-destructive">{antwort.meldung}</p>}
        {antwort?.status === "ok" && verbundene.length === 0 && (
          <p className="text-sm text-muted-foreground">Dort ist für dich keine Bibliothek freigegeben.</p>
        )}
        <ul className="divide-y">
          {verbundene.map((lib) => (
            <li key={lib.id} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="text-sm break-words">{lib.label}</p>
                <div className="flex flex-wrap gap-1 pt-1">
                  <Badge variant="secondary">verbunden</Badge>
                  <Badge variant="outline">{ROLLE[lib.rolle]}</Badge>
                  {lib.auchAufDiesemGeraet && <Badge variant="destructive">auch auf diesem Gerät</Badge>}
                </div>
              </div>
              <Button variant="outline" size="sm" onClick={() => setHinweis(OEFFNEN_GESPERRT)}>Öffnen</Button>
            </li>
          ))}
        </ul>
        {hinweis && <p className="text-sm text-muted-foreground">{hinweis}</p>}
      </section>
    </div>
  )
}
