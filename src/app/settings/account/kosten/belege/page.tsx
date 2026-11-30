import { Metadata } from "next"
import { Suspense } from "react"
import { Separator } from '@ks/ui'
import { BelegeSection } from "@/components/settings/account/belege/belege-section"

export const metadata: Metadata = {
  title: "Mein Konto - Kostenbelege",
  description: "Die Belege, aus denen die Monatskosten der Plattform kommen.",
}

// Mein Konto > Belege — nur fuer den Admin der Plattform (KS_ADMIN_EMAIL), Welle K6.
export default function BelegePage() {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Kostenbelege</h3>
        <p className="text-sm text-muted-foreground">
          Was der Betrieb tatsächlich kostet: Rechnungen für Datenbank, Server und Speicher, die Rechnungen der Sprachmodelle
          als Gegenprobe und die Arbeit. Monatskosten kommen nur aus diesen Belegen — es gibt keine freie Eingabe.
        </p>
      </div>
      <Separator />
      {/* Der Monat steht in der Adresszeile (nuqs) — das braucht eine Suspense-Grenze. */}
      <Suspense fallback={<p className="text-sm text-muted-foreground">Lädt…</p>}>
        <BelegeSection />
      </Suspense>
    </div>
  )
}
