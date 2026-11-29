import { Suspense } from "react"
import { Metadata } from "next"
import { Separator } from '@ks/ui'
import { SpeicherSection } from "@/components/settings/account/speicher/speicher-section"

export const metadata: Metadata = {
  title: "Mein Konto - Speicher",
  description: "Was jede Bibliothek in der Datenbank belegt.",
}

// Mein Konto > Speicher — nur fuer den Admin der Plattform (KS_ADMIN_EMAIL).
export default function SpeicherPage() {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Speicher</h3>
        <p className="text-sm text-muted-foreground">
          Was jede Bibliothek in der Datenbank belegt — Dokumente, Textbausteine, Embeddings, Twins — und wie
          sich die monatlichen Kosten für Server und Datenbank danach aufteilen. Eine Zeile aufklappen zeigt
          die Sammlungen der Bibliothek.
        </p>
      </div>
      <Separator />
      <Suspense fallback={null}>
        <SpeicherSection />
      </Suspense>
    </div>
  )
}
