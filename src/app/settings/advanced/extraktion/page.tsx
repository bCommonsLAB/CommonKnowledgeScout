import { Metadata } from "next"
import { Suspense } from "react"
import { Separator } from '@ks/ui'
import { ExtractionForm, FreigabeForm, OriginaleForm } from "@/components/settings/library"

export const metadata: Metadata = {
  title: "Bibliothek - Erweitert · Extraktion",
  description: "Voreinstellungen der Extraktion: Namen, Sprachen, Anhänge, Mindest-Freigabe der Dateien, Ablage und Anzeige des Originals.",
}

// Erweitert · Extraktion (Plan speicher-verbindungen-und-library-anlage, Teil B)
export default function Page() {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Extraktion</h3>
        <p className="text-sm text-muted-foreground">Bekannte Namen, Sprachen der Aufnahmen, Anhänge als Text in der Suche die Mindest-Freigabe der Dateien und wie das Original abgelegt und gezeigt wird.</p>
      </div>
      <Separator />
      <Suspense fallback={<div className="text-center text-muted-foreground">Lädt...</div>}>
        <ExtractionForm />
        <FreigabeForm />
        <OriginaleForm />
      </Suspense>
    </div>
  )
}
