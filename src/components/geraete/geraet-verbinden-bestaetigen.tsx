"use client"

/**
 * @fileoverview Bestaetigung „Dieses Geraet verbinden“ an der Web-Instanz (Welle O4).
 *
 * Nach dem Klick stellt die Web-Instanz einen Einmal-Code aus und leitet auf
 * `/geraet-verbinden/fertig` weiter; dort holt ihn die App ab. Abbrechen
 * leitet ohne Code weiter, damit die App das Fenster schliesst.
 */

import { useState } from "react"
import { Button } from "@ks/ui"

interface Props {
  geraetName: string
  challenge: string
  zustand: string
}

function weiter(params: Record<string, string>): void {
  window.location.replace(`/geraet-verbinden/fertig?${new URLSearchParams(params).toString()}`)
}

export function GeraetVerbindenBestaetigen({ geraetName, challenge, zustand }: Props) {
  const [arbeitet, setArbeitet] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const vollstaendig = geraetName !== "" && challenge !== "" && zustand !== ""

  const verbinden = async () => {
    setArbeitet(true)
    setFehler(null)
    try {
      const antwort = await fetch("/api/geraete/anfrage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ geraetName, challenge }),
      })
      const daten = (await antwort.json().catch(() => ({}))) as { code?: string; error?: string }
      if (!antwort.ok || typeof daten.code !== "string") {
        throw new Error(daten.error ?? `Die Web-Instanz hat mit ${antwort.status} geantwortet`)
      }
      weiter({ code: daten.code, zustand })
    } catch (e) {
      setFehler(e instanceof Error ? e.message : String(e))
      setArbeitet(false)
    }
  }

  if (!vollstaendig) {
    return (
      <p className="text-sm text-destructive">
        Diese Seite öffnet die Desktop-App beim Verbinden. Direkt aufgerufen fehlt ihr, welches Gerät verbunden werden soll.
      </p>
    )
  }

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-medium">Gerät verbinden</h1>
      <p className="text-sm">
        Das Gerät <strong className="break-words">„{geraetName}“</strong> möchte sich mit deinem Konto verbinden.
      </p>
      <p className="text-sm text-muted-foreground">
        Danach sieht die Desktop-App die Bibliotheken, an denen du hier mitarbeitest, und darf dort dasselbe wie du.
        Unter „Mein Konto → Verbundene Geräte“ kannst du das Gerät jederzeit wieder trennen.
      </p>
      {fehler && <p className="text-sm text-destructive">{fehler}</p>}
      <div className="flex gap-2">
        <Button onClick={verbinden} disabled={arbeitet}>Verbinden</Button>
        <Button variant="outline" onClick={() => weiter({ abgebrochen: "1", zustand })} disabled={arbeitet}>
          Abbrechen
        </Button>
      </div>
    </div>
  )
}
