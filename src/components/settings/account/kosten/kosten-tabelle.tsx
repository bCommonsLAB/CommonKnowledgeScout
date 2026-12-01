"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@ks/ui"
import { formatBytes } from "@/lib/speicher/format"
import { befragenText, geld, ohneAngabeText, type BetragText } from "@/lib/verbrauch/admin-darstellung"
import { energieZeile } from "@/lib/verbrauch/admin-energie"
import { belegtText, datenhaltungText, monatsKachel } from "@/lib/verbrauch/admin-datenhaltung"
import { anteilText, gesamtBetragText } from "@/lib/verbrauch/admin-hochrechnung"
import type { KostenUebersicht, KostenZeile } from "@/types/admin-kosten"

const SPALTEN = 6

function Betrag({ betrag, zusatz = [] }: { betrag: BetragText; zusatz?: Array<string | null> }) {
  const zeilen = [betrag.hinweis, ...zusatz].filter((z): z is string => z !== null)
  return (
    <div>
      <span className="tabular-nums">{betrag.text}</span>
      {zeilen.map((zeile) => (
        <span key={zeile} className="block text-xs text-muted-foreground">{zeile}</span>
      ))}
    </div>
  )
}

function Zeile({ zeile, monat }: { zeile: KostenZeile; monat: string }) {
  const router = useRouter()
  const pfad = `/settings/account/kosten/${encodeURIComponent(zeile.libraryId)}?month=${monat}`
  return (
    <TableRow className="cursor-pointer" onClick={() => router.push(pfad)}>
      <TableCell>
        <Link href={pfad} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
          {zeile.label ?? "(ohne Namen)"}
        </Link>
        <span className="block text-xs text-muted-foreground">{zeile.libraryId}</span>
      </TableCell>
      {zeile.fehler !== undefined || !zeile.erstellen || !zeile.befragen ? (
        <TableCell colSpan={2} className="text-destructive">
          Nicht gelesen: {zeile.fehler ?? "ohne Meldung"}
        </TableCell>
      ) : (
        <>
          <TableCell>
            <Betrag
              betrag={gesamtBetragText(zeile.erstellen)}
              zusatz={[
                energieZeile(zeile.erstellen, zeile.erstellen.abgeschnitten),
                ohneAngabeText(zeile.erstellen.ohneAngabe),
                zeile.erstellen.abgeschnitten ? "unvollständig: mehr Einträge als die Obergrenze" : null,
              ]}
            />
          </TableCell>
          <TableCell>
            <Betrag
              betrag={befragenText(zeile.befragen)}
              zusatz={[zeile.befragen.abgeschnitten ? "unvollständig: mehr Fragen als die Obergrenze" : null]}
            />
          </TableCell>
        </>
      )}
      <TableCell><Betrag betrag={datenhaltungText(zeile.datenhaltung)} /></TableCell>
      <TableCell className="tabular-nums">{belegtText(zeile.datenhaltung)}</TableCell>
      <TableCell className="tabular-nums">{zeile.erstellen ? anteilText(zeile.erstellen.gemessenAnteil, zeile.erstellen.gemessenAnteilMindestens) : "–"}</TableCell>
    </TableRow>
  )
}

/** Eine Zeile je Library, darunter „Summe" und „Gemeinsam und verwaist"; ein Klick öffnet die Library. */
export function KostenTabelle({ daten }: { daten: KostenUebersicht }) {
  const { summe, datenhaltung, gemeinsam, nichtMehrVorhanden: fort } = daten
  return (
    <div className="rounded-md border overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Library</TableHead>
            <TableHead>Erstellen (einmalig)</TableHead>
            <TableHead>Befragen (Monat)</TableHead>
            <TableHead>Datenhaltung (Monat)</TableHead>
            <TableHead>Belegt</TableHead>
            <TableHead>Davon gemessen</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {daten.libraries.length === 0 && (
            <TableRow>
              <TableCell colSpan={SPALTEN} className="text-muted-foreground">Auf dieser Plattform gibt es keine Library.</TableCell>
            </TableRow>
          )}
          {daten.libraries.map((zeile) => <Zeile key={zeile.libraryId} zeile={zeile} monat={daten.monat} />)}
        </TableBody>
        <TableFooter>
          {fort && (
            <TableRow>
              <TableCell className="font-medium">
                Nicht mehr vorhandene Libraries
                <span className="block text-xs font-normal text-muted-foreground">{fort.libraries === 1 ? "1 Library" : `${fort.libraries} Libraries`} im Schnappschuss, die es nicht mehr gibt — ihr Anteil gehört zur Summe</span>
              </TableCell>
              <TableCell>–</TableCell>
              <TableCell>–</TableCell>
              <TableCell className="tabular-nums">
                {fort.betragEur === null ? "–" : geld(fort.betragEur, "EUR")}
                {fort.betragEur !== null && <span className="block text-xs font-normal text-muted-foreground">verteilt</span>}
              </TableCell>
              <TableCell className="tabular-nums">{formatBytes(fort.belegtBytes)}</TableCell>
              <TableCell>–</TableCell>
            </TableRow>
          )}
          <TableRow>
            <TableCell className="font-medium">Summe</TableCell>
            <TableCell><Betrag betrag={gesamtBetragText(summe.erstellen)} zusatz={[energieZeile(summe.erstellen, summe.erstellen.unvollstaendig)]} /></TableCell>
            <TableCell><Betrag betrag={befragenText(summe.befragen)} /></TableCell>
            <TableCell><Betrag betrag={monatsKachel(datenhaltung)} /></TableCell>
            <TableCell className="tabular-nums">
              {datenhaltung.schnappschuss ? formatBytes(datenhaltung.schnappschuss.summe.libraries) : "–"}
              {datenhaltung.schnappschuss?.unvollstaendig && <span className="block text-xs font-normal text-destructive">unvollständig gemessen</span>}
            </TableCell>
            <TableCell className="tabular-nums">{anteilText(summe.erstellen.gemessenAnteil, summe.erstellen.gemessenAnteilMindestens)}</TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="font-medium">
              Gemeinsam und verwaist
              <span className="block text-xs font-normal text-muted-foreground">Sammlungen ohne Library (Aufträge, Fragen-Log, Konten …) und Reste gelöschter Libraries</span>
            </TableCell>
            <TableCell>–</TableCell>
            <TableCell>–</TableCell>
            <TableCell>
              {gemeinsam === null ? "kein Schnappschuss" : datenhaltung.verteiltEur === null ? "–" : "umgelegt"}
              {gemeinsam !== null && datenhaltung.verteiltEur !== null && (
                <span className="block text-xs font-normal text-muted-foreground">im Betrag der Libraries enthalten, nicht {geld(0, "EUR")}</span>
              )}
            </TableCell>
            <TableCell className="tabular-nums">
              {gemeinsam === null ? "–" : formatBytes(gemeinsam.belegtBytes)}
              {gemeinsam !== null && (
                <span className="block text-xs font-normal text-muted-foreground">gemeinsam {formatBytes(gemeinsam.gemeinsamBytes)} · verwaist {formatBytes(gemeinsam.verwaistBytes)}</span>
              )}
            </TableCell>
            <TableCell>–</TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  )
}
