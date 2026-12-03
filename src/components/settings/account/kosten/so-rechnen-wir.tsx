import { Card, CardContent, CardHeader, CardTitle } from "@ks/ui"
import { datumText } from "@/lib/verbrauch/admin-darstellung"
import { WH_PRO_MINUTE, WH_PRO_SEITE } from "@/lib/verbrauch/energie"
import { WH_PRO_1000_TOKENS } from "@/lib/verbrauch/rechnen"

const wh = (wert: number) => new Intl.NumberFormat("de-DE").format(wert)

interface SoRechnenWirProps {
  /** Ältester gemessener Eintrag; null, wenn noch nichts erfasst ist. */
  von: string | null
  kostenVerfuegbar: boolean
}

/** Erklärt, was die Zahlen der Kosten-Seiten bedeuten — und was noch fehlt. */
export function SoRechnenWir({ von, kostenVerfuegbar }: SoRechnenWirProps) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">So rechnen wir</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>
            <strong className="font-medium text-foreground">Erstellen</strong> zählt gemessene Läufe
            {von ? ` seit ${datumText(von)}` : " seit Beginn der Messung (noch kein Eintrag)"}: jeden Aufruf, den der
            Secretary für einen Job gemeldet hat, auch gescheiterte.
          </li>
          <li>
            Ein Betrag mit <strong className="font-medium text-foreground">≈</strong> enthält eine Hochrechnung:
            Für ältere Dokumente gibt es keine Messwerte; sie sind aus gemessenen Läufen gleicher Art geschätzt
            (Preis je Seite, Minute oder Dokument, Stichprobe über alle Libraries). Die Schätzung entsteht nur im
            Nachtrag-Lauf, wird nie zu einem Messwert, und „Davon gemessen“ nennt den gemessenen Anteil am Betrag.
            Ohne Nachtrag-Lauf fehlt der ältere Bestand in der Summe.
          </li>
          <li>
            Ein Betrag mit <strong className="font-medium text-foreground">≥</strong> ist eine Untergrenze: Für einen
            Teil der Aufrufe ist kein Preis bekannt. „ohne Preis“ heißt: gar kein Preis bekannt, nicht 0.
            „0 € · kein Modell“ heißt: Der Weg arbeitet ohne Modell.
          </li>
          <li>
            <strong className="font-medium text-foreground">Energie</strong> beim Erstellen ist eine obere Grenze, kein
            Messwert: {wh(WH_PRO_1000_TOKENS)} Wh je 1.000 Tokens (unabhängige Schätzung, Epoch AI), dazu als Annahme
            {" "}{wh(WH_PRO_SEITE)} Wh je Seite Texterkennung und {wh(WH_PRO_MINUTE)} Wh je Minute Transkription. Aufrufe aus
            dem Speicher und Wege ohne Modell zählen 0; Aufrufe ohne Angabe und ältere Hochrechnungen ohne Energie fehlen
            — dann steht „mindestens“ da. Hochgerechnet wird die Energie aus derselben Stichprobe wie der Preis.
            Datenhaltung ist nicht enthalten.
          </li>
          <li>
            <strong className="font-medium text-foreground">Befragen</strong> sind die beantworteten Fragen des
            gewählten Monats. Antworten aus dem Antwort-Speicher kosten nichts.
          </li>
          <li>
            <strong className="font-medium text-foreground">Datenhaltung</strong> (Server, Datenbank, Speicher) kommt
            aus den Kostenbelegen des Monats, verteilt im Verhältnis des belegten Platzes laut Schnappschuss desselben
            Monats. Der Betrag ist ein Anteil, kein Messwert. „kein Beleg“ und „kein Schnappschuss“ heißen: Für den
            Monat gibt es keinen Betrag — nicht 0 und nicht der Vormonat.
          </li>
          <li>
            Nicht messbar und deshalb nicht in „Belegt“: der Vektor-Suchindex (er liegt außerhalb der Sammlung) und
            Dateien im Speicher des Owners, die nie erschlossen wurden.
          </li>
          <li>
            {kostenVerfuegbar
              ? "Der Secretary meldet US-Dollar; umgerechnet wird mit dem Kurs aus VERBRAUCH_USD_EUR_KURS."
              : "Kein Kurs gesetzt (VERBRAUCH_USD_EUR_KURS): Erstellen steht in US-Dollar, Befragen ohne Betrag."}
          </li>
        </ul>
      </CardContent>
    </Card>
  )
}
