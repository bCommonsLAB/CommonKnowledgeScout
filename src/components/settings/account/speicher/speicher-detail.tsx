"use client"

/**
 * Aufgeklappte Zeile einer Library: ihre Sammlungen und — auf Knopfdruck —
 * die Aufschluesselung nach Dokumenten, Textbausteinen, Embeddings, Quellen
 * und Blob-Dateien.
 */

import { useState } from "react"
import { Button } from "@ks/ui"
import type { VektorArt } from "@/lib/speicher/library-aufschluesseln"
import type { LibrarySpeicher } from "@/lib/speicher/zuordnen"
import { formatBytes, formatZahl } from "./format"
import { useLibraryAufschluesselung } from "./use-speicher"

const ARTEN: Record<string, string> = {
  meta: "Dokumente (Metadaten)",
  chunk: "Textbausteine",
  chapterSummary: "Kapitel-Zusammenfassungen",
}

function Zeile({ name, werte }: { name: string; werte: string[] }) {
  return (
    <tr className="border-t">
      <td className="py-1 pr-4">{name}</td>
      {werte.map((wert, i) => <td key={i} className="py-1 pl-4 text-right tabular-nums">{wert}</td>)}
    </tr>
  )
}

function Kopf({ spalten }: { spalten: string[] }) {
  return (
    <thead>
      <tr className="text-muted-foreground">
        {spalten.map((s, i) => <th key={s} className={`pb-1 font-normal ${i === 0 ? "text-left" : "pl-4 text-right"}`}>{s}</th>)}
      </tr>
    </thead>
  )
}

const artName = (a: VektorArt): string => ARTEN[a.art] ?? a.art

export function SpeicherDetail({ eintrag }: { eintrag: LibrarySpeicher }) {
  const [angefordert, setAngefordert] = useState(false)
  const detail = useLibraryAufschluesselung(eintrag.library.id, angefordert)
  const d = detail.data

  return (
    <div className="space-y-4 py-2 text-xs">
      <table className="w-full">
        <Kopf spalten={["Sammlung", "Einträge", "Daten (roh)", "Auf der Platte", "Indizes"]} />
        <tbody>
          {eintrag.sammlungen.map((s) => (
            <Zeile key={s.name} name={`${s.rolle} — ${s.name}`} werte={[formatZahl(s.dokumente), formatBytes(s.datenBytes), formatBytes(s.speicherBytes), formatBytes(s.indexBytes)]} />
          ))}
        </tbody>
      </table>
      {eintrag.sammlungen.length === 0 && <p className="text-muted-foreground">Keine Sammlungen in der Datenbank.</p>}

      {!angefordert && (
        <Button type="button" size="sm" variant="outline" onClick={() => setAngefordert(true)}>
          Aufschlüsseln (Embeddings, Quellen, Blob)
        </Button>
      )}
      {angefordert && detail.isPending && <p className="text-muted-foreground" role="status">Liest die Dokumente der Bibliothek…</p>}
      {detail.error && <p className="text-destructive" role="alert">Aufschlüsselung fehlgeschlagen: {detail.error.message}</p>}

      {d && (
        <div className="space-y-4">
          {d.vektoren ? (
            <table className="w-full">
              <Kopf spalten={[`Inhalt der Vektor-Sammlung${d.vektoren.dimension ? ` (${formatZahl(d.vektoren.dimension)} Dimensionen)` : ""}`, "Einträge", "Daten (roh)", "davon Embeddings", "davon Text"]} />
              <tbody>
                {d.vektoren.arten.map((a) => (
                  <Zeile key={a.art} name={artName(a)} werte={[formatZahl(a.dokumente), formatBytes(a.bytes), a.mitEmbedding > 0 ? `${formatBytes(a.embeddingBytes)} (${formatZahl(a.mitEmbedding)})` : "–", a.textBytes > 0 ? formatBytes(a.textBytes) : "–"]} />
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-muted-foreground">Die Bibliothek hat keine Vektor-Sammlung in ihrer Konfiguration.</p>
          )}
          <ul className="space-y-1">
            <li>
              Erschlossene Quelldateien: <strong>{formatZahl(d.quellen.anzahl)}</strong>
              {d.quellen.mitGroesse > 0 && <> — {formatBytes(d.quellen.quellBytes)} im Speicher des Owners (Größe bekannt bei {formatZahl(d.quellen.mitGroesse)})</>}
              {d.quellen.anzahl > d.quellen.mitGroesse && <> · {formatZahl(d.quellen.anzahl - d.quellen.mitGroesse)} ohne Größenangabe</>}
              ; ihre Twins belegen {formatBytes(d.quellen.twinBytes)} (roh) in der Datenbank.
            </li>
            <li>
              {d.blob
                ? <>Blob-Speicher „{d.blob.container}“: <strong>{formatZahl(d.blob.dateien)}</strong> Dateien, {formatBytes(d.blob.bytes)}.</>
                : <>Blob-Speicher: {d.blobHinweis ?? "keine Angabe"}</>}
            </li>
          </ul>
        </div>
      )}
    </div>
  )
}
