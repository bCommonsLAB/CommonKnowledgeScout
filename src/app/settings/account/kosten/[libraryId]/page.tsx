import { Metadata } from "next"
import { KostenDetailSection } from "@/components/settings/account/kosten/kosten-detail"

export const metadata: Metadata = {
  title: "Mein Konto - Kosten einer Library",
  description: "Was die Erschließung einer Library je Schritt gekostet hat.",
}

// Mein Konto > Kosten > eine Library — nur fuer den Admin der Plattform (KS_ADMIN_EMAIL), Welle K7.
export default async function KostenLibraryPage({ params }: { params: Promise<{ libraryId: string }> }) {
  const { libraryId } = await params
  return <KostenDetailSection libraryId={libraryId} />
}
