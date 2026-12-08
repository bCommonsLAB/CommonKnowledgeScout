"use client"

/**
 * @fileoverview Erfassen bei einer verbundenen Library (Welle H2).
 *
 * Statt den Erfassungs-Knopf still wegzulassen, zeigt die Galerie ihn
 * gesperrt mit Klartext, wenn die Library hier nicht geaendert werden kann
 * (`faehigkeiten.aendern === false`). Sonst kommt der uebergebene Knopf.
 */
import type { ReactNode } from "react"
import { FilePlus2 } from "lucide-react"
import { Button } from "@ks/ui"
import { useLibraries } from "@ks/shell/react"

const GRUND = "Diese Bibliothek liegt an einer Web-Instanz. Erfassen geht von hier aus noch nicht; bitte in der Web-Instanz im Browser."

export function ErfassenOderGesperrt({ libraryId, children }: { libraryId: string; children: ReactNode }) {
  const library = useLibraries().find((l) => l.id === libraryId)
  if (library?.faehigkeiten?.aendern !== false) return <>{children}</>
  return (
    <span title={GRUND}>
      <Button variant="outline" size="sm" disabled aria-label={`Erfassen gesperrt: ${GRUND}`}>
        <FilePlus2 className="h-4 w-4" />
        <span className="hidden sm:inline">Erfassen gesperrt</span>
      </Button>
    </span>
  )
}
