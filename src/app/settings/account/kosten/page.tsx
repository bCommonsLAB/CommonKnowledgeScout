import { Metadata } from "next"
import { Suspense } from "react"
import { Separator } from '@ks/ui'
import { KostenUebersichtSection } from "@/components/settings/account/kosten/kosten-uebersicht"

export const metadata: Metadata = {
  title: "Mein Konto - Kosten",
  description: "Was das Erstellen, Befragen und Aufbewahren jeder Library kostet.",
}

// Mein Konto > Kosten — nur fuer den Admin der Plattform (KS_ADMIN_EMAIL), Welle K7.
export default function KostenPage() {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Was kostet welche Library?</h3>
        <p className="text-sm text-muted-foreground">
          Drei Arten von Kosten: <strong className="font-medium">Erstellen</strong> fällt einmal je Dokument an,
          {" "}<strong className="font-medium">Befragen</strong> bei jeder Frage,
          {" "}<strong className="font-medium">Datenhaltung</strong> jeden Monat (Server, Datenbank, Speicher).
        </p>
      </div>
      <Separator />
      {/* Der Monat steht in der Adresszeile (nuqs) — das braucht eine Suspense-Grenze. */}
      <Suspense fallback={<p className="text-sm text-muted-foreground">Lädt…</p>}>
        <KostenUebersichtSection />
      </Suspense>
    </div>
  )
}
