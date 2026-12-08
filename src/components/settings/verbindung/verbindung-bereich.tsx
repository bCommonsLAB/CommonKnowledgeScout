"use client"

/**
 * @fileoverview Bereich „Web-Instanz“ der Desktop-App (Welle O4).
 *
 * Nicht verbunden: Adresse eingeben, „Verbinden…“ oeffnet das Anmelde-Fenster
 * der Web-Instanz. Verbunden: wohin, als welches Geraet, „Trennen“, und die
 * Liste der Bibliotheken — die laedt erst, wenn eine Verbindung besteht.
 * Den Schluessel sieht die Person nie; die Routen liefern ihn nicht.
 */

import dynamic from "next/dynamic"
import { useCallback, useEffect, useState } from "react"
import { Button, Input } from "@ks/ui"
import { fehlerText, type VerbindungsStand } from "./verbindung-typen"

const GeraetSecretary = dynamic(() => import("./geraet-secretary").then((m) => m.GeraetSecretary), { ssr: false })

const VerbundeneLibrariesListe = dynamic(
  () => import("./verbundene-libraries-liste").then((m) => m.VerbundeneLibrariesListe),
  { ssr: false, loading: () => <p className="text-sm text-muted-foreground">Bibliotheken werden geladen…</p> },
)

export function VerbindungBereich() {
  const [stand, setStand] = useState<VerbindungsStand | null>(null)
  const [adresse, setAdresse] = useState("")
  const [arbeitet, setArbeitet] = useState<"verbinden" | "trennen" | null>(null)
  const [meldung, setMeldung] = useState<{ text: string; fehler: boolean } | null>(null)

  const laden = useCallback(async () => {
    const antwort = await fetch("/api/verbindung", { cache: "no-store" })
    if (!antwort.ok) throw new Error(await fehlerText(antwort))
    setStand((await antwort.json()) as VerbindungsStand)
  }, [])

  useEffect(() => {
    laden().catch((e: unknown) => setMeldung({ text: e instanceof Error ? e.message : String(e), fehler: true }))
  }, [laden])

  const ausfuehren = async (art: "verbinden" | "trennen") => {
    setArbeitet(art)
    setMeldung(null)
    try {
      const antwort = await fetch("/api/verbindung", {
        method: art === "verbinden" ? "POST" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: art === "verbinden" ? JSON.stringify({ adresse }) : undefined,
      })
      if (!antwort.ok) throw new Error(await fehlerText(antwort))
      if (art === "trennen") {
        const { meldung: text, amServerWiderrufen } = (await antwort.json()) as { meldung: string; amServerWiderrufen: boolean }
        setMeldung({ text, fehler: !amServerWiderrufen })
      }
      await laden()
    } catch (e) {
      setMeldung({ text: e instanceof Error ? e.message : String(e), fehler: true })
    } finally {
      setArbeitet(null)
    }
  }

  const hinweis = meldung && (
    <p className={meldung.fehler ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{meldung.text}</p>
  )

  if (stand === null) return hinweis || <p className="text-sm text-muted-foreground">Wird geladen…</p>
  if (!stand.moeglich) return <p className="text-sm text-destructive">{stand.grund}</p>

  if (!stand.verbunden) {
    return (
      <div className="rounded-lg border p-4 space-y-3">
        {stand.stoerung && (
          <div className="space-y-2">
            <p className="text-sm text-destructive">{stand.stoerung}</p>
            <Button variant="outline" size="sm" onClick={() => ausfuehren("trennen")} disabled={arbeitet !== null}>
              Gespeicherte Verbindung löschen
            </Button>
          </div>
        )}
        <label className="text-sm font-medium" htmlFor="web-instanz-adresse">Adresse der Web-Instanz</label>
        <div className="flex gap-2">
          <Input
            id="web-instanz-adresse"
            placeholder="https://knowledgescout.beispiel.org"
            value={adresse}
            onChange={(e) => setAdresse(e.target.value)}
            disabled={arbeitet !== null}
          />
          <Button onClick={() => ausfuehren("verbinden")} disabled={arbeitet !== null || adresse.trim() === ""}>
            Verbinden…
          </Button>
        </div>
        {arbeitet === "verbinden" && (
          <p className="text-sm text-muted-foreground">Ein Fenster der Web-Instanz ist offen. Bitte dort anmelden und bestätigen.</p>
        )}
        {hinweis}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border p-4 space-y-2">
        <p className="text-sm">
          Verbunden mit <strong className="break-all">{stand.adresse}</strong> als Gerät „{stand.geraetName}“
          seit {new Date(stand.verbundenAm).toLocaleString("de-DE")}.
        </p>
        <Button variant="outline" size="sm" onClick={() => ausfuehren("trennen")} disabled={arbeitet !== null}>
          Trennen
        </Button>
        {hinweis}
      </div>
      <VerbundeneLibrariesListe />
      <GeraetSecretary />
    </div>
  )
}
