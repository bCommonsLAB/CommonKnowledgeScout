import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ks/ui"
import { SCHRITT_NAMEN, betragText, jeEinheitText, mengeText, ohneAngabeText, zahl } from "@/lib/verbrauch/admin-darstellung"
import type { SchrittKosten } from "@/types/admin-kosten"

function Zeile({ schritt }: { schritt: SchrittKosten }) {
  const betrag = betragText(schritt)
  const zusatz = [
    betrag.hinweis,
    ohneAngabeText(schritt.ohneAngabe),
    schritt.gescheitert > 0 ? `${zahl(schritt.gescheitert)} gescheitert (haben gekostet)` : null,
  ].filter((z): z is string => z !== null)
  return (
    <TableRow>
      <TableCell>
        <span className="font-medium">{SCHRITT_NAMEN[schritt.schritt]}</span>
        <span className="block text-xs text-muted-foreground">
          {zahl(schritt.jobs)} Jobs · {zahl(schritt.aufrufe)} Aufrufe
          {schritt.modelle.length > 0 ? ` · ${schritt.modelle.join(", ")}` : ""}
        </span>
      </TableCell>
      <TableCell className="tabular-nums">{mengeText(schritt)}</TableCell>
      <TableCell>
        <span className="tabular-nums">{betrag.text}</span>
        {zusatz.map((zeile) => (
          <span key={zeile} className="block text-xs text-muted-foreground">{zeile}</span>
        ))}
      </TableCell>
      <TableCell className="tabular-nums">{jeEinheitText(schritt)}</TableCell>
      {/* Gespeichert und gelesen werden bisher nur gemessene Einträge; „hochgerechnet" kommt mit Welle K5. */}
      <TableCell className="text-muted-foreground">gemessen</TableCell>
    </TableRow>
  )
}

/** „Erstellen: was die Erschließung gekostet hat" — eine Zeile je Schritt. */
export function SchritteTabelle({ schritte }: { schritte: SchrittKosten[] }) {
  return (
    <div className="rounded-md border overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Schritt</TableHead>
            <TableHead>Menge</TableHead>
            <TableHead>Kosten</TableHead>
            <TableHead>Je Einheit</TableHead>
            <TableHead>Herkunft</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {schritte.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="text-muted-foreground">
                Für diese Library ist noch kein Lauf erfasst. Das heißt nicht 0 €: Gemessen wird erst, seit die
                Erschließung ihren Verbrauch speichert (Welle K4); älterer Bestand ist noch nicht hochgerechnet (Welle K5).
              </TableCell>
            </TableRow>
          )}
          {schritte.map((schritt) => <Zeile key={schritt.schritt} schritt={schritt} />)}
        </TableBody>
      </Table>
    </div>
  )
}
