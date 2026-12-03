import { Card, CardContent, CardHeader, CardTitle } from "@ks/ui"

interface KostenKachelProps {
  titel: string
  wert: string
  /** Zeilen unter dem Wert; null-Einträge entfallen. */
  hinweise?: Array<string | null>
}

/** Kachel der Kosten-Seiten: Titel, ein Wert, erklärende Zeilen. */
export function KostenKachel({ titel, wert, hinweise = [] }: KostenKachelProps) {
  const zeilen = hinweise.filter((h): h is string => h !== null)
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{titel}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        <p className="text-2xl font-semibold tabular-nums">{wert}</p>
        {zeilen.map((zeile) => (
          <p key={zeile} className="text-xs text-muted-foreground">{zeile}</p>
        ))}
      </CardContent>
    </Card>
  )
}
