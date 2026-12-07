"use client"

/**
 * @fileoverview Liste der verbundenen Geraete mit „Trennen“ (Welle O4).
 *
 * Zeigt Name, verbunden seit, zuletzt benutzt. Schluessel gibt es hier nicht
 * zu sehen: Die Web-Instanz kennt nur ihren Pruefwert.
 */

import { useCallback, useEffect, useState } from "react"
import { Button } from "@ks/ui"

interface Geraet {
  kennung: string
  geraetName: string
  angelegtAm: string
  zuletztBenutzt: string | null
}

async function fehlerText(antwort: Response, standard: string): Promise<string> {
  const daten = (await antwort.json().catch(() => ({}))) as { error?: string }
  return daten.error ?? `${standard} (${antwort.status})`
}

const datum = (wert: string) => new Date(wert).toLocaleString("de-DE")

export function VerbundeneGeraeteListe() {
  const [geraete, setGeraete] = useState<Geraet[] | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const [arbeitet, setArbeitet] = useState(false)

  const laden = useCallback(async () => {
    const antwort = await fetch("/api/geraete", { cache: "no-store" })
    if (!antwort.ok) throw new Error(await fehlerText(antwort, "Liste konnte nicht geladen werden"))
    setGeraete(((await antwort.json()) as { geraete: Geraet[] }).geraete)
  }, [])

  useEffect(() => {
    laden().catch((e: unknown) => setFehler(e instanceof Error ? e.message : String(e)))
  }, [laden])

  const trennen = async (geraet: Geraet) => {
    if (!window.confirm(`„${geraet.geraetName}“ trennen? Das Gerät wird ab sofort abgewiesen.`)) return
    setArbeitet(true)
    setFehler(null)
    try {
      const antwort = await fetch(`/api/geraete/${geraet.kennung}`, { method: "DELETE" })
      if (!antwort.ok && antwort.status !== 404) throw new Error(await fehlerText(antwort, "Trennen fehlgeschlagen"))
      await laden()
    } catch (e) {
      setFehler(e instanceof Error ? e.message : String(e))
    } finally {
      setArbeitet(false)
    }
  }

  return (
    <div className="rounded-lg border p-4 space-y-3">
      {fehler && <p className="text-sm text-destructive">{fehler}</p>}
      {geraete === null && !fehler && <p className="text-sm text-muted-foreground">Wird geladen…</p>}
      {geraete !== null && geraete.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Noch kein Gerät verbunden. In der Desktop-App: Einstellungen → Web-Instanz → Verbinden.
        </p>
      )}
      {geraete !== null && geraete.length > 0 && (
        <ul className="divide-y">
          {geraete.map((g) => (
            <li key={g.kennung} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="text-sm break-words">{g.geraetName}</p>
                <p className="text-xs text-muted-foreground">
                  Verbunden seit {datum(g.angelegtAm)}
                  {g.zuletztBenutzt ? ` · zuletzt benutzt ${datum(g.zuletztBenutzt)}` : ""}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => trennen(g)} disabled={arbeitet}>
                Trennen
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
