import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ks/ui"
import { formatAnteil, formatBytes } from "@/lib/speicher/format"
import type { LibraryAufschluesselung } from "@/lib/speicher/library-aufschluesseln"
import { stufen, TEIL_NAMEN, zusammensetzung, type TeilArt } from "@/lib/speicher/zusammensetzung"
import { zahl } from "@/lib/verbrauch/admin-darstellung"

const FARBEN: Record<TeilArt, string> = {
  embeddings: "bg-sky-600",
  indizes: "bg-amber-500",
  twins: "bg-emerald-600",
  text: "bg-violet-500",
  metadaten: "bg-neutral-400",
}

/**
 * Zusammensetzung („Woraus die X bestehen") und „Vom Original zum Suchindex" —
 * aus der Aufschlüsselung, die jetzt gemessen wurde. `indexBytes` kommt aus dem
 * Schnappschuss des Monats; fehlt er, fehlen die Indizes in der Aufstellung.
 */
export function DatenhaltungAufschluesselung({ daten, indexBytes }: { daten: LibraryAufschluesselung; indexBytes: number | null }) {
  const z = zusammensetzung(daten, indexBytes)
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h5 className="text-sm font-medium">{z ? `Woraus die ${formatBytes(z.gesamtBytes)} bestehen` : "Zusammensetzung"}</h5>
        {z ? (
          <>
            <div className="flex h-4 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
              {z.teile.map((t) => <div key={t.art} className={FARBEN[t.art]} style={{ width: `${t.anteil * 100}%` }} />)}
            </div>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {z.teile.map((t) => (
                <li key={t.art} className="inline-flex items-center gap-1">
                  <span className={`inline-block h-2 w-2 rounded-full ${FARBEN[t.art]}`} aria-hidden="true" />
                  {TEIL_NAMEN[t.art]} {formatAnteil(t.anteil)} · {formatBytes(t.bytes)}
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              Rohgrößen (unkomprimiert), jetzt gemessen; die Indizes wie auf der Platte{indexBytes === null ? " — sie fehlen hier, weil der Monat keinen Schnappschuss hat" : ""}.
              „Belegt“ oben ist kleiner, weil die Datenbank komprimiert.
              {daten.vektoren?.dimension ? ` Embeddings mit ${zahl(daten.vektoren.dimension)} Dimensionen.` : ""}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Für diese Library liegen keine Daten in der Datenbank.</p>
        )}
      </div>

      <div className="space-y-2">
        <h5 className="text-sm font-medium">Vom Original zum Suchindex</h5>
        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Stufe</TableHead>
                <TableHead className="text-right">Anzahl</TableHead>
                <TableHead className="text-right">Größe</TableHead>
                <TableHead>Wo es liegt</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stufen(daten, indexBytes).map((s) => (
                <TableRow key={s.name}>
                  <TableCell className="font-medium">{s.name}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.anzahl === null ? "–" : zahl(s.anzahl)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {s.bytes === null ? (s.ohneGroesse ?? "–") : formatBytes(s.bytes)}
                    {s.bytes !== null && s.ohneGroesse && <span className="block text-xs text-muted-foreground">{s.ohneGroesse}</span>}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{s.ort}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  )
}
