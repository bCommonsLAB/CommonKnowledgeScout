"use client"

/**
 * Konto-Seite „Speicher": was jede Library in der Datenbank belegt, und wie
 * sich die Monatskosten (Server + Datenbank) danach aufteilen. Sehen darf das
 * nur der Admin der Plattform (`KS_ADMIN_EMAIL`); die Routen prüfen das selbst.
 * Die Monatskosten stehen in der Adresse (`?kosten=`), gespeichert wird nichts.
 */

import { Fragment, useMemo, useState } from "react"
import { parseAsFloat, useQueryState } from "nuqs"
import { ChevronDown, ChevronRight } from "lucide-react"
import { Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ks/ui"
import { kostenAufteilen, type SammlungZeile } from "@/lib/speicher/zuordnen"
import { formatAnteil, formatBytes, formatEuro, formatZahl } from "./format"
import { SpeicherDetail } from "./speicher-detail"
import { useSpeicher } from "./use-speicher"

function Nebenliste({ titel, hinweis, zeilen }: { titel: string; hinweis: string; zeilen: SammlungZeile[] }) {
  if (zeilen.length === 0) return null
  const summe = zeilen.reduce((n, z) => n + z.belegtBytes, 0)
  return (
    <details className="rounded-md border p-3 text-sm">
      <summary className="cursor-pointer font-medium">{titel}: {formatZahl(zeilen.length)} Sammlungen, {formatBytes(summe)}</summary>
      <p className="mt-2 text-xs text-muted-foreground">{hinweis}</p>
      <ul className="mt-2 space-y-0.5 text-xs">
        {zeilen.map((z) => (
          <li key={z.name} className="flex justify-between gap-4">
            <span className="truncate">{z.name}</span>
            <span className="shrink-0 tabular-nums">{formatZahl(z.dokumente)} Einträge · {formatBytes(z.belegtBytes)}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}

export function SpeicherSection() {
  const speicher = useSpeicher()
  const [kosten, setKosten] = useQueryState("kosten", parseAsFloat)
  const [offen, setOffen] = useState<string | null>(null)
  const d = speicher.data
  const kostenGueltig = kosten === null || (Number.isFinite(kosten) && kosten >= 0)
  const anteile = useMemo(
    () => new Map((d ? kostenAufteilen(d.libraries, kostenGueltig ? kosten : null) : []).map((a) => [a.libraryId, a])),
    [d, kosten, kostenGueltig],
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <Label htmlFor="speicher-kosten">Monatskosten Server + Datenbank (€)</Label>
          <Input
            id="speicher-kosten"
            type="number"
            min={0}
            step="0.01"
            className="w-48"
            placeholder="z. B. 120"
            value={kosten ?? ""}
            onChange={(e) => void setKosten(e.target.value === "" ? null : Number(e.target.value))}
          />
          {!kostenGueltig && <p className="text-xs text-destructive">Bitte einen Betrag ≥ 0 angeben.</p>}
        </div>
        {d && (
          <p className="text-sm text-muted-foreground">
            Datenbank gesamt: <strong>{formatBytes(d.summe.gesamt)}</strong> — Bibliotheken {formatBytes(d.summe.libraries)}, gemeinsam {formatBytes(d.summe.gemeinsam)}, verwaist {formatBytes(d.summe.verwaist)}
          </p>
        )}
      </div>

      {speicher.error && <p className="text-sm text-destructive" role="alert">Speicher nicht geladen: {speicher.error.message}</p>}
      {speicher.isPending && <p className="text-sm text-muted-foreground" role="status">Lädt…</p>}
      {d && d.fehler.length > 0 && (
        <p className="text-sm text-destructive" role="alert">
          {formatZahl(d.fehler.length)} Sammlungen ohne Kennzahlen — sie fehlen in den Summen: {d.fehler.map((f) => `${f.name} (${f.grund})`).join("; ")}
        </p>
      )}
      {d && d.mehrfachBeansprucht.length > 0 && (
        <p className="text-sm text-destructive" role="alert">
          Vektor-Sammlungen, die mehrere Bibliotheken nennen (unter „verwaist“ geführt): {d.mehrfachBeansprucht.map((m) => `${m.name} ← ${m.libraryIds.join(", ")}`).join("; ")}
        </p>
      )}

      {d && (
        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Bibliothek</TableHead>
                <TableHead className="text-right">Einträge</TableHead>
                <TableHead className="text-right hidden lg:table-cell">Daten (roh)</TableHead>
                <TableHead className="text-right hidden lg:table-cell">Indizes</TableHead>
                <TableHead className="text-right">Belegt</TableHead>
                <TableHead className="text-right">Anteil</TableHead>
                <TableHead className="text-right">Kosten / Monat</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {d.libraries.map((l) => {
                const a = anteile.get(l.library.id)
                const istOffen = offen === l.library.id
                return (
                  <Fragment key={l.library.id}>
                    <TableRow className="cursor-pointer" onClick={() => setOffen(istOffen ? null : l.library.id)} aria-expanded={istOffen}>
                      <TableCell>
                        <span className="inline-flex items-center gap-1 font-medium">
                          {istOffen ? <ChevronDown className="h-4 w-4" aria-hidden="true" /> : <ChevronRight className="h-4 w-4" aria-hidden="true" />}
                          {l.library.label}
                        </span>
                        <span className="block pl-5 text-xs text-muted-foreground">{l.library.ownerEmail}</span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatZahl(l.dokumente)}</TableCell>
                      <TableCell className="text-right tabular-nums hidden lg:table-cell">{formatBytes(l.datenBytes)}</TableCell>
                      <TableCell className="text-right tabular-nums hidden lg:table-cell">{formatBytes(l.indexBytes)}</TableCell>
                      <TableCell className="text-right tabular-nums font-medium">{formatBytes(l.belegtBytes)}</TableCell>
                      <TableCell className="text-right tabular-nums">{a ? formatAnteil(a.anteil) : "–"}</TableCell>
                      <TableCell className="text-right tabular-nums">{a && a.kosten !== null ? formatEuro(a.kosten) : "–"}</TableCell>
                    </TableRow>
                    {istOffen && (
                      <TableRow>
                        <TableCell colSpan={7} className="bg-muted/30"><SpeicherDetail eintrag={l} /></TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {d && (
        <>
          <Nebenliste titel="Gemeinsam" hinweis="Sammlungen ohne Bezug zu einer einzelnen Bibliothek (Aufträge, Fragen-Log, Konten …). Die Kostenaufteilung legt sie anteilig auf die Bibliotheken um." zeilen={d.gemeinsam} />
          <Nebenliste titel="Verwaist" hinweis="Sammlungen, die nach einer Bibliothek benannt sind, die es nicht (mehr) gibt — Kandidaten zum Aufräumen." zeilen={d.verwaist} />
          <p className="text-xs text-muted-foreground">
            „Belegt“ = Daten auf der Platte (komprimiert) + Indizes der Sammlung, direkt aus der Datenbank gelesen. Der Vektor-Suchindex von Atlas liegt außerhalb und fehlt hier; er wächst mit Zahl und Dimension der Embeddings. Stand: {new Date(d.stand).toLocaleString("de-DE")}.
          </p>
        </>
      )}
    </div>
  )
}
