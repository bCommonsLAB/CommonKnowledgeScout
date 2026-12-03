"use client"

/**
 * Konto-Seite „Kosten einer Library" (Wellen K7 und K6, Figma B): was die
 * Erschließung je Schritt gekostet hat — gemessen und, seit Welle K5,
 * hochgerechnet (mit „≈") —, darunter die Datenhaltung im Monat aus der
 * Adresse (`?month=JJJJ-MM`, ohne Angabe der laufende).
 */

import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { parseAsString, useQueryState } from "nuqs"
import { datumText, ohneAngabeText, zahl } from "@/lib/verbrauch/admin-darstellung"
import { energieZeile } from "@/lib/verbrauch/admin-energie"
import { gesamtBetragText, hochrechnungHinweis } from "@/lib/verbrauch/admin-hochrechnung"
import { monatsName } from "@/lib/verbrauch/format"
import { aktuellerMonat } from "@/lib/verbrauch/rechnen"
import { DatenhaltungDetail } from "./datenhaltung-detail"
import { KostenKachel } from "./kosten-kachel"
import { SchritteTabelle } from "./schritte-tabelle"
import { SoRechnenWir } from "./so-rechnen-wir"
import { useKostenLibrary } from "./use-kosten"

export function KostenDetailSection({ libraryId }: { libraryId: string }) {
  const [angabe] = useQueryState("month", parseAsString)
  const monat = angabe ?? aktuellerMonat()
  // Ein ungültiger Monat geht unverändert an die Route; sie antwortet mit 400 und der Meldung.
  const { daten, laedt, fehler } = useKostenLibrary(libraryId, monat)
  const betrag = daten ? gesamtBetragText(daten.gesamt) : null

  return (
    <div className="space-y-6">
      <Link href={angabe ? `/settings/account/kosten?month=${encodeURIComponent(angabe)}` : "/settings/account/kosten"} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Kosten aller Libraries
      </Link>

      {fehler && <p className="text-sm text-destructive">Kosten nicht geladen: {fehler}</p>}
      {laedt && <p className="text-sm text-muted-foreground">Lädt…</p>}

      {daten && betrag && (
        <>
          <div>
            <h3 className="text-lg font-medium">{daten.label ?? "(ohne Namen)"}</h3>
            <p className="text-xs text-muted-foreground">{daten.libraryId}</p>
          </div>

          {daten.abgeschnitten && (
            <p className="text-sm text-destructive">
              Diese Library hat mehr Einträge als die Obergrenze der Auswertung — die Summen sind unvollständig.
            </p>
          )}

          <div className="grid gap-4 md:grid-cols-3">
            <KostenKachel
              titel="Kosten gesamt (Erstellen)"
              wert={betrag.text}
              hinweise={[energieZeile(daten.gesamt, daten.abgeschnitten), betrag.hinweis, ohneAngabeText(daten.gesamt.ohneAngabe)]}
            />
            <KostenKachel
              titel="Jobs"
              wert={zahl(daten.gesamt.jobs)}
              hinweise={[daten.von ? `gemessen von ${datumText(daten.von)} bis ${datumText(daten.bis)}` : "noch kein Lauf erfasst"]}
            />
            <KostenKachel
              titel="Aufrufe"
              wert={zahl(daten.gesamt.aufrufe)}
              hinweise={[`davon gescheitert: ${zahl(daten.gesamt.gescheitert)}`]}
            />
          </div>

          <div className="space-y-2">
            <h4 className="text-base font-medium">Erstellen: was die Erschließung gekostet hat</h4>
            <p className="text-sm text-muted-foreground">
              {daten.von ? `Gemessene Läufe seit ${datumText(daten.von)}.` : "Noch kein gemessener Lauf."}{" "}
              {hochrechnungHinweis(daten.hochrechnungVom)}
            </p>
            <SchritteTabelle schritte={daten.schritte} />
          </div>

          <DatenhaltungDetail libraryId={daten.libraryId} daten={daten.datenhaltung} monatName={monatsName(daten.datenhaltung.monat, "de-DE")} />

          <SoRechnenWir von={daten.von} kostenVerfuegbar={daten.kostenVerfuegbar} />
        </>
      )}
    </div>
  )
}
