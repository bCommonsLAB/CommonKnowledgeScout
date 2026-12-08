"use client"

/**
 * @fileoverview Bibliotheken auf diesem Geraet und an der Web-Instanz, getrennt (Welle O4).
 *
 * Wird erst nachgeladen, wenn eine Verbindung besteht. Die verbundenen
 * Bibliotheken tragen das Kennzeichen „verbunden“. Oeffnen (Welle H2) liest
 * sie an der Web-Instanz, nimmt sie in die Library-Liste dieser App auf und
 * fuehrt in die Galerie; geht es nicht (nicht erreichbar, kein Zugriff,
 * Geraet widerrufen), steht der Grund im Klartext da. Faellt die Verbindung
 * weg (widerrufen), verschwindet die Liste und die Meldung sagt, warum.
 */

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Badge, Button } from "@ks/ui"
import { useLibraries, useSetActiveLibraryId, useSetLibraries } from "@ks/shell/react"
import { fehlerText, type SecretaryStand, type VerbundeneLibrariesAntwort, type VerbundeneLibrary } from "./verbindung-typen"
import { librariesNeuLaden, verbundeneLibraryOeffnen } from "./verbundene-library-oeffnen"

const ROLLE = { owner: "eigene", "co-creator": "mitgestalten", reader: "lesen" } as const

/** Secretary-Stand als kurzes Kennzeichen; der Grund steht im Tooltip (E10). */
function SecretaryKennzeichen({ stand }: { stand: SecretaryStand }) {
  switch (stand.art) {
    case "uebernommen":
      return <Badge variant="outline" title="Aufträge auf diesem Gerät rufen den Secretary mit dem Zugang der Bibliothek.">Secretary</Badge>
    case "nur-lesen":
      return null
    case "ohne-zugang":
      return <Badge variant="outline" title={stand.meldung}>ohne Secretary</Badge>
    case "nicht-abgerufen":
      return <Badge variant="outline" title={stand.meldung}>{stand.bisher ? "Secretary (alter Stand)" : "ohne Secretary"}</Badge>
    default: {
      const unbekannt: never = stand
      throw new Error(`Unbekannter Secretary-Stand: ${JSON.stringify(unbekannt)}`)
    }
  }
}

function istAntwort(roh: unknown): roh is VerbundeneLibrariesAntwort {
  return roh !== null && typeof roh === "object" && typeof (roh as { status?: unknown }).status === "string"
}

export function VerbundeneLibrariesListe() {
  const lokale = useLibraries().filter((lib) => !lib.faehigkeiten?.kennzeichen)
  const setLibraries = useSetLibraries()
  const setActiveLibraryId = useSetActiveLibraryId()
  const router = useRouter()
  const [oeffnet, setOeffnet] = useState<string | null>(null)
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

  const oeffnen = useCallback(async (libraryId: string) => {
    setOeffnet(libraryId)
    setHinweis(null)
    try {
      const antwort = await verbundeneLibraryOeffnen(libraryId)
      if (antwort.status !== "ok") {
        setHinweis(antwort.meldung)
        if (antwort.status === "abgelehnt") {
          setLibraries(await librariesNeuLaden())
          await laden()
        }
        return
      }
      setLibraries(await librariesNeuLaden())
      setActiveLibraryId(libraryId)
      localStorage.setItem("activeLibraryId", libraryId)
      router.push("/library/gallery")
    } catch (e) {
      setHinweis(e instanceof Error ? e.message : String(e))
    } finally {
      setOeffnet(null)
    }
  }, [laden, router, setActiveLibraryId, setLibraries])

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
                  <SecretaryKennzeichen stand={lib.secretary} />
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={oeffnet !== null || lib.auchAufDiesemGeraet}
                title={lib.auchAufDiesemGeraet ? "Liegt auch auf diesem Gerät; wird darum nicht geöffnet." : undefined}
                onClick={() => void oeffnen(lib.id)}
              >
                {oeffnet === lib.id ? "Öffnet…" : "Öffnen"}
              </Button>
            </li>
          ))}
        </ul>
        {hinweis && <p className="text-sm text-muted-foreground">{hinweis}</p>}
      </section>
    </div>
  )
}
