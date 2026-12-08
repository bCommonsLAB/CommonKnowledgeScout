"use client"

/**
 * @fileoverview Hinweis fuer eine verbundene Library (Welle H2).
 *
 * Steht ueber Galerie und Archiv, wenn die aktive Library ihre Daten an
 * einer Web-Instanz hat. Die Oberflaeche fragt nur die Faehigkeiten der
 * Library (`faehigkeiten`), nie den Datenort oder die Desktop-Bruecke.
 * Was hier noch nicht geht (aendern, Sterne, Fragen, neue Auftraege, Dateien), steht im Klartext
 * da. „Erneut pruefen“ fragt die Web-Instanz; ist sie nicht erreichbar oder
 * das Geraet nicht mehr zugelassen, sagt der Hinweis das, statt still auf
 * etwas anderes auszuweichen.
 */
import { useState } from "react"
import type { LibraryFaehigkeiten } from "@ks/contracts"
import { Alert, AlertDescription, AlertTitle, Button } from "@ks/ui"
import { useActiveLibrary, useSetLibraries } from "@ks/shell/react"
import { librariesNeuLaden, verbundeneLibraryOeffnen } from "@/components/settings/verbindung/verbundene-library-oeffnen"

/** Welche Arbeiten bei dieser Library gesperrt sind, als lesbare Liste. */
export function gesperrteArbeiten(f: LibraryFaehigkeiten): string[] {
  const gesperrt: string[] = []
  if (!f.aendern) gesperrt.push("Ändern (Texte, Felder, Vorlagen, Einstellungen)")
  if (!f.sterneSetzen) gesperrt.push("Sterne setzen (nur Besitzerin und Co-Creators)")
  if (!f.fragenStellen) gesperrt.push("Fragen stellen")
  if (!f.auftraege) gesperrt.push("neue Aufträge (Transformieren, Übersetzen, Erschließen)")
  if (!f.auftraegeSehen) gesperrt.push("Aufträge ansehen")
  else if (!f.auftraegeSteuern) gesperrt.push("Aufträge abbrechen oder neu einreihen (nur Besitzerin und Co-Creators)")
  if (!f.dateien) gesperrt.push("Dateien und Archiv")
  return gesperrt
}

export function VerbundeneLibraryHinweis() {
  const library = useActiveLibrary()
  const setLibraries = useSetLibraries()
  const [zustand, setZustand] = useState<string | null>(null)
  const [prueft, setPrueft] = useState(false)
  const faehigkeiten = library?.faehigkeiten
  if (!library || !faehigkeiten?.kennzeichen) return null

  const pruefen = async () => {
    setPrueft(true)
    try {
      const antwort = await verbundeneLibraryOeffnen(library.id)
      setZustand(antwort.status === "ok" ? "Die Web-Instanz antwortet; die Daten sind aktuell gelesen." : antwort.meldung)
      if (antwort.status === "abgelehnt") setLibraries(await librariesNeuLaden())
    } catch (e) {
      setZustand(e instanceof Error ? e.message : String(e))
    } finally {
      setPrueft(false)
    }
  }

  const gesperrt = gesperrteArbeiten(faehigkeiten)
  return (
    <Alert className="mb-3">
      <AlertTitle>{faehigkeiten.sterneSetzen ? "Verbundene Library: lesen und Sterne setzen" : "Verbundene Library: nur lesen"}</AlertTitle>
      <AlertDescription className="space-y-2">
        {faehigkeiten.hinweis && <p>{faehigkeiten.hinweis}</p>}
        {gesperrt.length > 0 && <p>Hier noch gesperrt: {gesperrt.join("; ")}. Das geht in der Web-Instanz im Browser.</p>}
        {zustand && <p className="font-medium">{zustand}</p>}
        <Button variant="outline" size="sm" disabled={prueft} onClick={() => void pruefen()}>
          {prueft ? "Prüft…" : "Verbindung prüfen"}
        </Button>
      </AlertDescription>
    </Alert>
  )
}

/**
 * Archiv-Sperre: Bei einer Library ohne Dateizugriff zeigt das Archiv
 * diesen Klartext statt einer leeren oder fehlerhaften Ansicht.
 */
export function ArchivGesperrt() {
  return (
    <div className="p-8 space-y-3">
      <VerbundeneLibraryHinweis />
      <p className="text-sm text-muted-foreground">
        Das Archiv (Ordner und Dateien) dieser Library liegt an der Web-Instanz. Von dieser App aus lässt es sich noch nicht
        öffnen. Die Galerie mit Dokumenten, Facetten und Chats steht dir zum Lesen offen.
      </p>
    </div>
  )
}
