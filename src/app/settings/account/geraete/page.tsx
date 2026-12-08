/**
 * @fileoverview Seite „Verbundene Geräte“ unter Mein Konto (Welle O4).
 *
 * Listet die Desktop-Apps, die fuer die Person handeln duerfen, und trennt
 * eines einzeln. Nur an der Web-Instanz (Modus `clerk`); im Modus `lokal`
 * weist die Middleware `/settings/account/*` ab.
 */
import { VerbundeneGeraeteListe } from "@/components/settings/account/verbundene-geraete-liste"

export default function VerbundeneGeraeteSeite() {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Verbundene Geräte</h3>
        <p className="text-sm text-muted-foreground">
          Desktop-Apps, die mit deinem Konto verbunden sind. Ein Gerät darf hier genau das, was du darfst — nicht mehr.
          Hast du ein Gerät verloren, trenne es hier: Ab dann wird es abgewiesen.
        </p>
      </div>
      <VerbundeneGeraeteListe />
    </div>
  )
}
