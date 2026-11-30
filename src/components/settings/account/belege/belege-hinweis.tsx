import { Card, CardContent, CardHeader, CardTitle } from "@ks/ui"

/** „So werden Belege zu Monatskosten" (Figma E) — die Regeln, nach denen gerechnet wird. */
export function BelegeHinweis() {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">So werden Belege zu Monatskosten</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>
            Ein Beleg über mehrere Monate wird <strong className="font-medium text-foreground">gleichmäßig</strong> auf seine
            Monate verteilt. Ein angebrochener Monat zählt mit dem Bruchteil, der abgedeckt ist: 15.11. bis 14.12. gibt dem
            November 16 von 30 Tagen, dem Dezember 14 von 31.
          </li>
          <li>
            <strong className="font-medium text-foreground">Nach belegtem Platz</strong>: Der Betrag des Monats wird im
            Verhältnis des belegten Platzes auf die Libraries verteilt — nach dem Schnappschuss der Größen desselben Monats.
            Ohne Schnappschuss wird der Monat nicht verteilt.
          </li>
          <li>
            <strong className="font-medium text-foreground">Sprachmodelle</strong> werden nie verteilt. Ihre Kosten sind schon
            je Frage und je Dokument gezählt; die Rechnung ist die Gegenprobe.
          </li>
          <li>
            <strong className="font-medium text-foreground">Arbeit</strong> wird erfasst, aber weder verteilt noch öffentlich
            gezeigt.
          </li>
          <li>
            Ein Monat ohne Beleg heißt „kein Beleg“ — nicht 0 € und nicht der Betrag des Vormonats.
          </li>
          <li>
            Belege werden in Euro erfasst. Die Rechnung als Datei lässt sich noch nicht ablegen.
          </li>
          <li>
            Gerechnet wird beim Lesen: Ein neuer, geänderter oder gelöschter Beleg wirkt sofort auf alle Monate seines Zeitraums.
          </li>
        </ul>
      </CardContent>
    </Card>
  )
}
