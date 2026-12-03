import { Card, CardContent, CardHeader, CardTitle } from "@ks/ui"
import { geld } from "@/lib/verbrauch/admin-darstellung"
import { gegenprobeText } from "@/lib/verbrauch/admin-datenhaltung"
import type { Gegenprobe } from "@/types/admin-datenhaltung"

/**
 * Gegenprobe für Sprachmodelle (Welle K6): Rechnungen der Anbieter gegen das,
 * was je Frage und je Dokument gemessen ist. Rechnungen werden nie verteilt.
 */
export function GegenprobeKasten({ gegenprobe, monatName, kostenVerfuegbar }: { gegenprobe: Gegenprobe; monatName: string; kostenVerfuegbar: boolean }) {
  const t = gegenprobeText(gegenprobe, kostenVerfuegbar)
  const teil = (betrag: number | null) => (betrag === null ? "ohne Betrag" : geld(betrag, "EUR"))
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">Gegenprobe Sprachmodelle im {monatName}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Rechnungen (Belege)</dt>
          <dd className="tabular-nums">{t.belege}</dd>
          <dt className="text-muted-foreground">Gemessen</dt>
          <dd className="tabular-nums">
            {t.gemessen}
            <span className="block text-xs text-muted-foreground">Befragen {teil(gegenprobe.befragenEur)} · Erstellen im Monat {teil(gegenprobe.erstellenEur)}</span>
          </dd>
          <dt className="text-muted-foreground">Differenz</dt>
          <dd className="tabular-nums">{t.differenz ?? "–"}</dd>
        </dl>
        {t.hinweise.map((h) => <p key={h} className="text-xs text-muted-foreground">{h}</p>)}
        <p className="text-xs text-muted-foreground">
          Die Differenz zeigt, was die Messung nicht erfasst: Aufrufe ohne Library-Kennung, Läufe ohne Preis, Arbeit außerhalb
          einer Library. Rechnungen für Sprachmodelle werden nie auf Libraries verteilt — diese Kosten sind schon je Frage und je
          Dokument gezählt.
        </p>
      </CardContent>
    </Card>
  )
}
