"use client"

/**
 * @fileoverview Eigener Secretary dieses Geraets (Welle T2, aus PR #598).
 *
 * Normalfall: Fuer jeden Auftrag holt die App ein Ticket der Web-Instanz;
 * hier ist nichts zu tun. Hat das Buero einen eigenen Secretary, traegt man
 * ihn hier ein; er gilt dann fuer alle verbundenen Libraries STATT der
 * Tickets. Den Schluessel zeigt die Seite nie wieder an.
 */

import { useCallback, useEffect, useState } from "react"
import { Button, Input } from "@ks/ui"
import { fehlerText, type SecretaryHandStand } from "./verbindung-typen"

export function GeraetSecretary() {
  const [stand, setStand] = useState<SecretaryHandStand | null>(null)
  const [adresse, setAdresse] = useState("")
  const [schluessel, setSchluessel] = useState("")
  const [arbeitet, setArbeitet] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)

  const senden = useCallback(async (methode: "GET" | "PUT" | "DELETE", body?: unknown) => {
    setArbeitet(true)
    setFehler(null)
    try {
      const antwort = await fetch("/api/verbindung/secretary", {
        method: methode,
        cache: "no-store",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      })
      if (!antwort.ok) throw new Error(await fehlerText(antwort))
      setStand((await antwort.json()) as SecretaryHandStand)
      setSchluessel("")
    } catch (e) {
      setFehler(e instanceof Error ? e.message : String(e))
    } finally {
      setArbeitet(false)
    }
  }, [])

  useEffect(() => {
    void senden("GET")
  }, [senden])

  if (stand === null) return fehler ? <p className="text-sm text-destructive">{fehler}</p> : null

  return (
    <div className="rounded-lg border p-4 space-y-2">
      <h4 className="text-sm font-medium">Secretary für Aufträge auf diesem Gerät</h4>
      {stand.eingetragen ? (
        <>
          <p className="text-sm">
            Eigener Secretary <strong className="break-all">{stand.adresse}</strong>, eingetragen am{" "}
            {new Date(stand.eingetragenAm).toLocaleString("de-DE")}. Er gilt für alle verbundenen Bibliotheken
            statt der Tickets der Web-Instanz. Jeder Auftrag zeigt, welcher Secretary lief.
          </p>
          <Button variant="outline" size="sm" onClick={() => void senden("DELETE")} disabled={arbeitet}>
            Eigenen Secretary entfernen
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Für jeden Auftrag holt die App ein Ticket der Web-Instanz; einen Schlüssel braucht sie dafür nicht. Nur
            wenn euer Büro einen eigenen Secretary betreibt, hier eintragen; er gilt dann statt der Tickets.
          </p>
          <div className="flex gap-2">
            <Input placeholder="https://secretary.beispiel.org" value={adresse} disabled={arbeitet}
              onChange={(e) => setAdresse(e.target.value)} aria-label="Adresse des Secretary" />
            <Input type="password" autoComplete="off" placeholder="Schlüssel" value={schluessel} disabled={arbeitet}
              onChange={(e) => setSchluessel(e.target.value)} aria-label="Schlüssel des Secretary" />
            <Button size="sm" onClick={() => void senden("PUT", { adresse, schluessel })}
              disabled={arbeitet || adresse.trim() === "" || schluessel.trim() === ""}>
              Eintragen
            </Button>
          </div>
        </>
      )}
      {fehler && <p className="text-sm text-destructive">{fehler}</p>}
    </div>
  )
}
