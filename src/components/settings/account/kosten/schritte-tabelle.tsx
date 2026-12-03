import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ks/ui"
import { SCHRITT_NAMEN, jeEinheitText, mengeText, ohneAngabeText, zahl } from "@/lib/verbrauch/admin-darstellung"
import { energieZeile } from "@/lib/verbrauch/admin-energie"
import { gesamtBetragText, herkunftText, mengeZeilen, postenSchluessel, postenText } from "@/lib/verbrauch/admin-hochrechnung"
import type { SchrittKosten } from "@/types/admin-kosten"

function Zeile({ schritt }: { schritt: SchrittKosten }) {
  const betrag = gesamtBetragText(schritt)
  const zusatz = [
    energieZeile(schritt),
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
      <TableCell className="tabular-nums">
        {/* Gemessene Menge, darunter die der Hochrechnung — nie nur ein Strich, wenn der Schritt geschaetzt ist. */}
        {mengeZeilen(mengeText(schritt), schritt.posten).map((zeile) => (
          <span key={zeile} className="block">{zeile}</span>
        ))}
      </TableCell>
      <TableCell>
        <span className="tabular-nums">{betrag.text}</span>
        {zusatz.map((zeile) => (
          <span key={zeile} className="block text-xs text-muted-foreground">{zeile}</span>
        ))}
      </TableCell>
      <TableCell>
        <span className="tabular-nums">{jeEinheitText(schritt)}</span>
        {/* Preis je Einheit und Stichprobe der Hochrechnung — je Posten eine Zeile. */}
        {schritt.posten.map((posten) => (
          <span key={postenSchluessel(posten)} className="block text-xs text-muted-foreground">{posten.ohneModell ? "" : "≈ "}{postenText(posten)}</span>
        ))}
      </TableCell>
      <TableCell className="text-muted-foreground">{herkunftText(schritt)}</TableCell>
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
                Für diese Library ist kein Lauf gemessen und keine Hochrechnung gelaufen. Das heißt nicht 0 €:
                Gemessen wird erst, seit die Erschließung ihren Verbrauch speichert; der ältere Bestand kommt erst
                mit einem Nachtrag-Lauf dazu (Brücke: verbrauch_nachtragen).
              </TableCell>
            </TableRow>
          )}
          {schritte.map((schritt) => <Zeile key={schritt.schritt} schritt={schritt} />)}
        </TableBody>
      </Table>
    </div>
  )
}
