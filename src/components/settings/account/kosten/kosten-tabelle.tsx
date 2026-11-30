"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ks/ui"
import { befragenText, datumText, ohneAngabeText, type BetragText } from "@/lib/verbrauch/admin-darstellung"
import { anteilText, gesamtBetragText } from "@/lib/verbrauch/admin-hochrechnung"
import type { KostenZeile } from "@/types/admin-kosten"
import { DATENHALTUNG_OFFEN } from "./kosten-kachel"

const detailPfad = (libraryId: string) => `/settings/account/kosten/${encodeURIComponent(libraryId)}`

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

function Zeile({ zeile }: { zeile: KostenZeile }) {
  const router = useRouter()
  const pfad = detailPfad(zeile.libraryId)
  return (
    <TableRow className="cursor-pointer" onClick={() => router.push(pfad)}>
      <TableCell>
        <Link href={pfad} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
          {zeile.label ?? "(ohne Namen)"}
        </Link>
        <span className="block text-xs text-muted-foreground">{zeile.libraryId}</span>
      </TableCell>
      {zeile.fehler !== undefined || !zeile.erstellen || !zeile.befragen ? (
        <TableCell colSpan={5} className="text-destructive">
          Nicht gelesen: {zeile.fehler ?? "ohne Meldung"}
        </TableCell>
      ) : (
        <>
          <TableCell>
            <Betrag
              betrag={gesamtBetragText(zeile.erstellen)}
              zusatz={[
                ohneAngabeText(zeile.erstellen.ohneAngabe),
                zeile.erstellen.abgeschnitten ? "unvollständig: mehr Einträge als die Obergrenze" : null,
              ]}
            />
          </TableCell>
          <TableCell className="tabular-nums">{anteilText(zeile.erstellen.gemessenAnteil, zeile.erstellen.gemessenAnteilMindestens)}</TableCell>
          <TableCell>
            <Betrag
              betrag={befragenText(zeile.befragen)}
              zusatz={[zeile.befragen.abgeschnitten ? "unvollständig: mehr Fragen als die Obergrenze" : null]}
            />
          </TableCell>
          <TableCell className="text-muted-foreground">{DATENHALTUNG_OFFEN}</TableCell>
          <TableCell className="tabular-nums">{datumText(zeile.erstellen.von)}</TableCell>
        </>
      )}
    </TableRow>
  )
}

/** Eine Zeile je Library; ein Klick öffnet die Schritte der Erschließung. */
export function KostenTabelle({ zeilen }: { zeilen: KostenZeile[] }) {
  return (
    <div className="rounded-md border overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Library</TableHead>
            <TableHead>Erstellen (einmalig)</TableHead>
            <TableHead>Davon gemessen</TableHead>
            <TableHead>Befragen (Monat)</TableHead>
            <TableHead>Datenhaltung</TableHead>
            <TableHead>Gemessen seit</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {zeilen.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="text-muted-foreground">Auf dieser Plattform gibt es keine Library.</TableCell>
            </TableRow>
          )}
          {zeilen.map((zeile) => <Zeile key={zeile.libraryId} zeile={zeile} />)}
        </TableBody>
      </Table>
    </div>
  )
}
