"use client"

/**
 * Abschnitt „Libraries mit unbekannten Modellen" (02.12.2026): jede Library
 * aller Personen, die an einem Modell-Feld einen Wert stehen hat, der in der
 * Auswahl nicht waehlbar ist (nicht in der Liste, abgeschaltet oder kein Text).
 * Owner-E-Mails sieht nur der Admin. Die Einstellung liegt bei der Library;
 * eine Adresse mit Library-Auswahl gibt es nicht, daher nur der Weg als Text.
 */

import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ks/ui"
import { unbekannteModelle } from "@/lib/llm-models/modell-verwendung"
import type { ModellVerwendung, ModellVerwendungStatus } from "@/types/sprachmodell"

const STATUS_TEXT: Record<Exclude<ModellVerwendungStatus, "aktiv">, string> = {
  fehlt: "nicht in der Liste",
  abgeschaltet: "abgeschaltet",
  ungueltig: "kein gültiger Wert",
}

interface Props {
  verwendungen: ModellVerwendung[] | null
  fehler: string | null
}

export function ModellVerwendungSection({ verwendungen, fehler }: Props) {
  const zeilen = verwendungen ? unbekannteModelle(verwendungen) : []
  return (
    <section className="space-y-2" data-modell-verwendung>
      <h4 className="text-base font-medium">Libraries mit unbekannten Modellen</h4>
      <p className="text-sm text-muted-foreground">
        Alle Libraries aller Personen, deren gespeichertes Modell (Transformation, Chat) in der Auswahl nicht
        wählbar ist. Die Verarbeitung schickt es trotzdem an den Dienst — bitte die Owner bitten, ein Modell zu wählen.
      </p>
      {fehler && <p className="text-sm text-destructive">Nicht geprüft: {fehler}</p>}
      {!verwendungen && !fehler && <p className="text-sm text-muted-foreground">Prüft…</p>}
      {verwendungen && zeilen.length === 0 && (
        <p className="text-sm text-muted-foreground">Keine — jede eingestellte Library nutzt ein aktives Modell der Liste.</p>
      )}
      {zeilen.length > 0 && (
        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Library</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead>Feld</TableHead>
                <TableHead>Gespeichert</TableHead>
                <TableHead className="hidden lg:table-cell">Einstellung</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {zeilen.map((v) => (
                <TableRow key={`${v.libraryId}|${v.ownerEmail ?? ""}|${v.feld}`}>
                  <TableCell>
                    <div className="font-medium">{v.label ?? "(ohne Namen)"}</div>
                    <div className="text-xs text-muted-foreground font-mono">{v.libraryId}</div>
                  </TableCell>
                  <TableCell className="text-sm">{v.ownerEmail ?? "(unbekannt)"}</TableCell>
                  <TableCell className="text-sm">{v.feldName}</TableCell>
                  <TableCell>
                    <div className="text-xs font-mono">{v.wert}</div>
                    {v.status !== "aktiv" && <Badge variant="destructive" className="my-0.5 whitespace-nowrap">{STATUS_TEXT[v.status]}</Badge>}
                  </TableCell>
                  <TableCell className="hidden lg:table-cell text-xs text-muted-foreground">{v.einstellung}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  )
}
