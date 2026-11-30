"use client"

/**
 * Konto-Seite „Kosten" (Welle K7, Figma A): alle Libraries der Plattform mit
 * Erstellen, Befragen und Datenhaltung. Nur für den Admin (`KS_ADMIN_EMAIL`);
 * die Route prüft das selbst.
 */

import { ChevronLeft, ChevronRight } from "lucide-react"
import { parseAsString, useQueryState } from "nuqs"
import { Button } from "@ks/ui"
import { befragenText, datumText, ohneAngabeText, zahl } from "@/lib/verbrauch/admin-darstellung"
import { anteilText, gesamtBetragText } from "@/lib/verbrauch/admin-hochrechnung"
import { monatVerschieben, monatsName } from "@/lib/verbrauch/format"
import { aktuellerMonat } from "@/lib/verbrauch/rechnen"
import { DATENHALTUNG_HINWEIS, DATENHALTUNG_OFFEN, KostenKachel } from "./kosten-kachel"
import { KostenTabelle } from "./kosten-tabelle"
import { SoRechnenWir } from "./so-rechnen-wir"
import { useKostenUebersicht } from "./use-kosten"

const MONAT = /^\d{4}-(0[1-9]|1[0-2])$/

export function KostenUebersichtSection() {
  const [angabe, setMonat] = useQueryState("month", parseAsString)
  const laufend = aktuellerMonat()
  const monat = angabe ?? laufend
  const gueltig = MONAT.test(monat)
  // Ein ungültiger Monat geht unverändert an die Route; sie antwortet mit 400 und der Meldung.
  const { daten, laedt, fehler } = useKostenUebersicht(monat)
  const summe = daten?.summe ?? null
  const erstellen = summe ? gesamtBetragText(summe.erstellen) : null
  const befragen = summe ? befragenText(summe.befragen) : null

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="icon" disabled={!gueltig} onClick={() => void setMonat(monatVerschieben(monat, -1))} title="Vorheriger Monat">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">Vorheriger Monat</span>
        </Button>
        <span className="min-w-36 text-center text-sm font-medium">{gueltig ? monatsName(monat, "de-DE") : monat}</span>
        <Button type="button" variant="outline" size="icon" disabled={!gueltig || monat >= laufend} onClick={() => void setMonat(monatVerschieben(monat, 1))} title="Nächster Monat">
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">Nächster Monat</span>
        </Button>
        {monat !== laufend && (
          <Button type="button" variant="ghost" size="sm" onClick={() => void setMonat(null)}>Laufender Monat</Button>
        )}
      </div>

      {fehler && <p className="text-sm text-destructive">Kosten nicht geladen: {fehler}</p>}
      {laedt && <p className="text-sm text-muted-foreground">Lädt…</p>}

      {daten && summe && erstellen && befragen && (
        <>
          {summe.fehler > 0 && (
            <p className="text-sm text-destructive">
              {zahl(summe.fehler)} von {zahl(daten.libraries.length)} Libraries nicht gelesen — die Summen sind unvollständig.
            </p>
          )}
          <div className="grid gap-4 md:grid-cols-3">
            <KostenKachel
              titel="Erstellen gesamt"
              wert={erstellen.text}
              hinweise={[
                erstellen.hinweis,
                ohneAngabeText(summe.erstellen.ohneAngabe),
                `${zahl(summe.erstellen.jobs)} Jobs, gemessen seit ${datumText(summe.erstellen.von)}`,
                summe.erstellen.unvollstaendig ? "unvollständig: nicht jede Library ist ganz gelesen" : null,
                summe.erstellen.hochgerechnetLibraries === 0
                  ? "Für keine Library ist der ältere Bestand hochgerechnet; er fehlt in der Summe."
                  : `Älterer Bestand hochgerechnet in ${zahl(summe.erstellen.hochgerechnetLibraries)} von ${zahl(daten.libraries.length)} Libraries; davon gemessen: ${anteilText(summe.erstellen.gemessenAnteil, summe.erstellen.gemessenAnteilMindestens)}.`,
              ]}
            />
            <KostenKachel
              titel={`Befragen im ${gueltig ? monatsName(monat, "de-DE") : "Monat"}`}
              wert={befragen.text}
              hinweise={[befragen.hinweis, summe.befragen.unvollstaendig ? "unvollständig: nicht jede Library ist ganz gelesen" : null]}
            />
            <KostenKachel titel="Datenhaltung" wert={DATENHALTUNG_OFFEN} hinweise={[DATENHALTUNG_HINWEIS]} />
          </div>
          <KostenTabelle zeilen={daten.libraries} />
          <SoRechnenWir von={summe.erstellen.von} kostenVerfuegbar={daten.kostenVerfuegbar} />
        </>
      )}
    </div>
  )
}
