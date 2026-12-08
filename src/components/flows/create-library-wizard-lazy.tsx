"use client"

/**
 * @fileoverview Anlege-Wizard, erst beim Oeffnen geladen.
 *
 * @description
 * Navigation und Library-Switcher stehen auf jeder Seite. Banden sie den
 * Wizard fest ein, lag er samt Formular-Bibliotheken und Einstellungs-Editoren
 * im Grundstock jeder Seite (Analyse `docs/analysis/ladezeiten-und-nachladen.md`,
 * Befund 1). Diese Huelle laedt ihn beim ersten Oeffnen nach und laesst ihn
 * danach eingebaut, damit das Schliessen wie bisher ausblendet.
 *
 * Seiten, die den Wizard selbst zeigen (Einstellungen, Start), duerfen ihn
 * weiter fest einbinden — dort gehoert er zur Seite.
 */

import * as React from "react"
import dynamic from "next/dynamic"

const CreateLibraryWizard = dynamic(
  () => import("./create-library-wizard").then((m) => m.CreateLibraryWizard),
  { ssr: false },
)

export interface CreateLibraryWizardLazyProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Nach erfolgreicher Anlage, vor der Weiterleitung ins Archiv. */
  onCreated?: (libraryId: string) => void
}

export function CreateLibraryWizardLazy({ open, onOpenChange, onCreated }: CreateLibraryWizardLazyProps) {
  // Einmal geoeffnet, bleibt der Wizard eingebaut.
  const [needed, setNeeded] = React.useState(open)
  React.useEffect(() => {
    if (open) setNeeded(true)
  }, [open])

  if (!open && !needed) return null
  return <CreateLibraryWizard open={open} onOpenChange={onOpenChange} onCreated={onCreated} />
}
