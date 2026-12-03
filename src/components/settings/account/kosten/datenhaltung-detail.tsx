"use client"

/**
 * „Datenhaltung im Detail" einer Library (Welle K6, Figma B, unterer Teil):
 * drei Kacheln aus Belegen und Schnappschuss des Monats, darunter — auf
 * Knopfdruck — Zusammensetzung und Stufen (jetzt gemessen), die Sammlungen
 * der Library und der Hinweis, was nicht messbar ist.
 */

import { useState } from "react"
import { Button } from "@ks/ui"
import { formatBytes } from "@/lib/speicher/format"
import { datumText, geld, zahl } from "@/lib/verbrauch/admin-darstellung"
import { datenhaltungText } from "@/lib/verbrauch/admin-datenhaltung"
import type { DatenhaltungLibrary } from "@/types/admin-datenhaltung"
import { DatenhaltungAufschluesselung } from "./datenhaltung-aufschluesselung"
import { KostenKachel } from "./kosten-kachel"
import { useAufschluesselung } from "./use-kosten"

export function DatenhaltungDetail({ libraryId, daten, monatName }: { libraryId: string; daten: DatenhaltungLibrary; monatName: string }) {
  const [angefordert, setAngefordert] = useState(false)
  const aufschluesselung = useAufschluesselung(libraryId, angefordert)
  const betrag = datenhaltungText(daten.anteil)
  const s = daten.schnappschuss

  return (
    <div className="space-y-4">
      <h4 className="text-base font-medium">Datenhaltung im Detail</h4>
      <div className="grid gap-4 md:grid-cols-3">
        <KostenKachel
          titel={`Datenhaltung im ${monatName}`}
          wert={betrag.text}
          hinweise={[betrag.hinweis, daten.monatBetragEur === null ? null : `von ${geld(daten.monatBetragEur, "EUR")} aus Belegen des Monats`]}
        />
        <KostenKachel
          titel="Belegt in der Datenbank"
          wert={s ? formatBytes(s.belegtBytes) : "–"}
          hinweise={s
            ? [`Daten ${formatBytes(s.speicherBytes)} (komprimiert) + Indizes ${formatBytes(s.indexBytes)}`, `Schnappschuss vom ${datumText(s.genommenAm)}`]
            : ["für diesen Monat nicht gemessen"]}
        />
        <KostenKachel
          titel="Einträge"
          wert={s ? zahl(s.dokumente) : "–"}
          hinweise={s ? [`in ${zahl(s.sammlungen.length)} Sammlungen · roh ${formatBytes(s.datenBytes)}`] : ["für diesen Monat nicht gemessen"]}
        />
      </div>

      {!angefordert && (
        <div className="space-y-1">
          <Button type="button" variant="outline" size="sm" onClick={() => setAngefordert(true)}>Zusammensetzung jetzt messen</Button>
          <p className="text-xs text-muted-foreground">
            Liest alle Dokumente der Library einmal durch (Embeddings, Texte, Quellen, Blob-Dateien). Gemessen wird der Stand von
            jetzt, nicht der des Schnappschusses.
          </p>
        </div>
      )}
      {aufschluesselung.laedt && <p className="text-sm text-muted-foreground" role="status">Liest die Dokumente der Library…</p>}
      {aufschluesselung.fehler && <p className="text-sm text-destructive" role="alert">Aufschlüsselung fehlgeschlagen: {aufschluesselung.fehler}</p>}
      {aufschluesselung.daten && <DatenhaltungAufschluesselung daten={aufschluesselung.daten} indexBytes={s?.indexBytes ?? null} />}

      {s && (
        <details className="rounded-md border p-3 text-sm">
          <summary className="cursor-pointer font-medium">Sammlungen in MongoDB: {zahl(s.sammlungen.length)}</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-1 pr-4 font-normal">Sammlung</th>
                  <th className="py-1 pr-4 text-right font-normal">Einträge</th>
                  <th className="py-1 pr-4 text-right font-normal">Daten (roh)</th>
                  <th className="py-1 pr-4 text-right font-normal">Auf der Platte</th>
                  <th className="py-1 text-right font-normal">Indizes</th>
                </tr>
              </thead>
              <tbody>
                {s.sammlungen.map((x) => (
                  <tr key={x.name} className="border-t">
                    <td className="py-1 pr-4">{x.rolle}<span className="block text-muted-foreground">{x.name}</span></td>
                    <td className="py-1 pr-4 text-right tabular-nums">{zahl(x.dokumente)}</td>
                    <td className="py-1 pr-4 text-right tabular-nums">{formatBytes(x.datenBytes)}</td>
                    <td className="py-1 pr-4 text-right tabular-nums">{formatBytes(x.speicherBytes)}</td>
                    <td className="py-1 text-right tabular-nums">{formatBytes(x.indexBytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      <div className="rounded-md border bg-muted/30 p-4 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">Was hier nicht steht</p>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>Der Vektor-Suchindex liegt außerhalb der Sammlung und ist nicht messbar. Er wächst mit Zahl und Dimension der Embeddings.</li>
          <li>Dateien im Speicher des Owners, die nie erschlossen wurden, kennt KnowledgeScout nicht. Der Speicher des Owners gehört nicht zu unseren Kosten.</li>
          <li>Der Betrag ist ein Anteil an den Belegen des Monats nach belegtem Platz — verteilt, nicht gemessen. Gemeinsame und verwaiste Sammlungen tragen die Libraries anteilig mit.</li>
        </ul>
      </div>
    </div>
  )
}
