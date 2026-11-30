"use client"

/**
 * Konto-Seite „Kosten einer Library" (Welle K7, Figma B, Teil Erstellen):
 * was die Erschließung je Schritt gekostet hat — gemessen und, seit Welle K5,
 * hochgerechnet (mit „≈"). Die Zusammensetzung des Speichers folgt mit Welle K6.
 */

import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { datumText, ohneAngabeText, zahl } from "@/lib/verbrauch/admin-darstellung"
import { gesamtBetragText, hochrechnungHinweis } from "@/lib/verbrauch/admin-hochrechnung"
import { DATENHALTUNG_HINWEIS, DATENHALTUNG_OFFEN, KostenKachel } from "./kosten-kachel"
import { SchritteTabelle } from "./schritte-tabelle"
import { SoRechnenWir } from "./so-rechnen-wir"
import { useKostenLibrary } from "./use-kosten"

export function KostenDetailSection({ libraryId }: { libraryId: string }) {
  const { daten, laedt, fehler } = useKostenLibrary(libraryId)
  const betrag = daten ? gesamtBetragText(daten.gesamt) : null

  return (
    <div className="space-y-6">
      <Link href="/settings/account/kosten" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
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
              hinweise={[betrag.hinweis, ohneAngabeText(daten.gesamt.ohneAngabe)]}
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

          <div className="space-y-1">
            <h4 className="text-base font-medium">Datenhaltung</h4>
            <p className="text-sm text-muted-foreground">{DATENHALTUNG_OFFEN}. {DATENHALTUNG_HINWEIS}</p>
          </div>

          <SoRechnenWir von={daten.von} kostenVerfuegbar={daten.kostenVerfuegbar} />
        </>
      )}
    </div>
  )
}
