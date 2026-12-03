"use client"

/**
 * Konto-Seite „Kosten" (Wellen K7 und K6, Figma A): alle Libraries der Plattform
 * mit Erstellen, Befragen und Datenhaltung (Belege des Monats, verteilt nach
 * belegtem Platz). Nur für den Admin (`KS_ADMIN_EMAIL`); die Route prüft das selbst.
 */

import { befragenText, datumText, ohneAngabeText, zahl } from "@/lib/verbrauch/admin-darstellung"
import { monatsKachel } from "@/lib/verbrauch/admin-datenhaltung"
import { anteilText, gesamtBetragText } from "@/lib/verbrauch/admin-hochrechnung"
import { DatenhaltungMonat } from "./datenhaltung-monat"
import { GegenprobeKasten } from "./gegenprobe-kasten"
import { KostenKachel } from "./kosten-kachel"
import { KostenTabelle } from "./kosten-tabelle"
import { MonatsWechsler, useMonatWahl } from "./monats-wechsler"
import { SoRechnenWir } from "./so-rechnen-wir"
import { useKostenUebersicht } from "./use-kosten"

export function KostenUebersichtSection() {
  const wahl = useMonatWahl()
  const { monat, laufend, monatName } = wahl
  // Ein ungültiger Monat geht unverändert an die Route; sie antwortet mit 400 und der Meldung.
  const { daten, laedt, fehler } = useKostenUebersicht(monat)
  const summe = daten?.summe ?? null
  const erstellen = summe ? gesamtBetragText(summe.erstellen) : null
  const befragen = summe ? befragenText(summe.befragen) : null
  const haltung = daten ? monatsKachel(daten.datenhaltung) : null

  return (
    <div className="space-y-6">
      <MonatsWechsler wahl={wahl} bisLaufend />

      {fehler && <p className="text-sm text-destructive">Kosten nicht geladen: {fehler}</p>}
      {laedt && <p className="text-sm text-muted-foreground">Lädt…</p>}

      {daten && summe && erstellen && befragen && haltung && (
        <>
          <DatenhaltungMonat daten={daten.datenhaltung} monatName={monatName} laufend={monat === laufend} />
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
              titel={`Befragen im ${monatName}`}
              wert={befragen.text}
              hinweise={[befragen.hinweis, summe.befragen.unvollstaendig ? "unvollständig: nicht jede Library ist ganz gelesen" : null]}
            />
            <KostenKachel titel={`Datenhaltung im ${monatName}`} wert={haltung.text} hinweise={[haltung.hinweis]} />
          </div>
          <KostenTabelle daten={daten} />
          <GegenprobeKasten gegenprobe={daten.gegenprobe} monatName={monatName} kostenVerfuegbar={daten.kostenVerfuegbar} />
          <SoRechnenWir von={summe.erstellen.von} kostenVerfuegbar={daten.kostenVerfuegbar} />
        </>
      )}
    </div>
  )
}
