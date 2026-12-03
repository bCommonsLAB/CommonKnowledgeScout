import { Metadata } from "next"
import { Suspense } from "react"
import { KostenDetailSection } from "@/components/settings/account/kosten/kosten-detail"

export const metadata: Metadata = {
  title: "Mein Konto - Kosten einer Library",
  description: "Was die Erschließung einer Library je Schritt gekostet hat und was ihre Datenhaltung im Monat kostet.",
}

// Mein Konto > Kosten > eine Library — nur fuer den Admin der Plattform (KS_ADMIN_EMAIL), Wellen K7 und K6.
export default async function KostenLibraryPage({ params }: { params: Promise<{ libraryId: string }> }) {
  const { libraryId } = await params
  // Der Monat steht in der Adresszeile (nuqs) — das braucht eine Suspense-Grenze.
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Lädt…</p>}>
      <KostenDetailSection libraryId={libraryId} />
    </Suspense>
  )
}
