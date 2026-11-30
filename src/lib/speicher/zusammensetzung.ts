/**
 * @fileoverview „Datenhaltung im Detail" einer Library (Welle K6, Figma B):
 * woraus ihre Daten bestehen und der Weg vom Original zum Suchindex. Rein,
 * ohne Datenbank.
 *
 * Zwei Masse stehen nebeneinander und werden nicht vermischt: die ROHGROESSE
 * (unkomprimiert, aus den Dokumenten gezaehlt) und der BELEGTE Platz (auf der
 * Platte, komprimiert, aus `$collStats`). Die Zusammensetzung nach Inhalt gibt
 * es nur roh; die Indizes nur wie belegt. Nicht messbar bleibt der
 * Vektor-Suchindex — er liegt ausserhalb der Sammlung.
 */

import type { LibraryAufschluesselung } from './library-aufschluesseln'

export const TEIL_NAMEN = {
  embeddings: 'Embeddings',
  indizes: 'Indizes',
  twins: 'Shadow Twins',
  text: 'Text der Bausteine',
  metadaten: 'Metadaten',
} as const
export type TeilArt = keyof typeof TEIL_NAMEN

export interface Teil {
  art: TeilArt
  bytes: number
  /** Anteil an der Summe aller Teile, 0 bis 1. */
  anteil: number
}

export interface Zusammensetzung {
  gesamtBytes: number
  /** Groesste zuerst; Teile mit 0 Bytes entfallen. */
  teile: Teil[]
}

/** Summen der Vektor-Sammlung ueber alle Arten von Eintraegen. */
function vektorSummen(a: LibraryAufschluesselung): { bytes: number; embeddingBytes: number; textBytes: number } {
  const arten = a.vektoren?.arten ?? []
  return {
    bytes: arten.reduce((s, x) => s + x.bytes, 0),
    embeddingBytes: arten.reduce((s, x) => s + x.embeddingBytes, 0),
    textBytes: arten.reduce((s, x) => s + x.textBytes, 0),
  }
}

/**
 * Teile der Daten in der Datenbank. `indexBytes` kommt aus dem Schnappschuss
 * (null = kein Schnappschuss: die Indizes fehlen dann in der Aufstellung, und
 * der Aufrufer sagt es). null, wenn nichts da ist.
 */
export function zusammensetzung(a: LibraryAufschluesselung, indexBytes: number | null): Zusammensetzung | null {
  const v = vektorSummen(a)
  const roh: Record<TeilArt, number> = {
    embeddings: v.embeddingBytes,
    indizes: indexBytes ?? 0,
    twins: a.quellen.twinBytes,
    text: v.textBytes,
    // Was in der Vektor-Sammlung weder Embedding noch Bausteintext ist: Felder der Dokumente und Bausteine.
    metadaten: Math.max(0, v.bytes - v.embeddingBytes - v.textBytes),
  }
  const gesamtBytes = Object.values(roh).reduce((s, x) => s + x, 0)
  if (gesamtBytes <= 0) return null
  const teile = (Object.keys(roh) as TeilArt[])
    .filter((art) => roh[art] > 0)
    .map((art): Teil => ({ art, bytes: roh[art], anteil: roh[art] / gesamtBytes }))
    .sort((x, y) => y.bytes - x.bytes)
  return { gesamtBytes, teile }
}

export interface Stufe {
  name: string
  /** null = nicht gezaehlt bzw. nicht messbar. */
  anzahl: number | null
  bytes: number | null
  /** Text statt Groesse, wenn `bytes` null ist („nicht messbar", „Größe unbekannt"). */
  ohneGroesse: string | null
  ort: string
}

const MONGO = 'MongoDB'

/** „Vom Original zum Suchindex": eine Zeile je Stufe, in der Reihenfolge der Verarbeitung. */
export function stufen(a: LibraryAufschluesselung, indexBytes: number | null): Stufe[] {
  const art = (name: string) => a.vektoren?.arten.find((x) => x.art === name) ?? null
  const meta = art('meta')
  const chunk = art('chunk')
  const embeddings = a.vektoren?.arten.reduce((s, x) => s + x.mitEmbedding, 0) ?? null
  const v = vektorSummen(a)
  const ohneGroesse = a.quellen.anzahl - a.quellen.mitGroesse
  return [
    {
      name: 'Quelldateien (erschlossen)',
      anzahl: a.quellen.anzahl,
      bytes: a.quellen.mitGroesse > 0 ? a.quellen.quellBytes : null,
      ohneGroesse: a.quellen.mitGroesse > 0 ? (ohneGroesse > 0 ? `${ohneGroesse} ohne Größenangabe` : null) : 'Größe unbekannt',
      ort: 'Speicher des Owners — nicht unsere Kosten',
    },
    {
      name: 'Bilder und Medien',
      anzahl: a.blob?.dateien ?? null,
      bytes: a.blob?.bytes ?? null,
      ohneGroesse: a.blob ? (a.blob.abgeschnitten ? 'mehr Dateien als die Obergrenze — Untergrenze' : null) : (a.blobHinweis ?? 'nicht gelesen'),
      ort: 'Blob-Speicher',
    },
    { name: 'Shadow Twins', anzahl: a.quellen.anzahl, bytes: a.quellen.twinBytes, ohneGroesse: null, ort: MONGO },
    { name: 'Dokumente', anzahl: meta?.dokumente ?? (a.vektoren ? 0 : null), bytes: meta?.bytes ?? (a.vektoren ? 0 : null), ohneGroesse: a.vektoren ? null : 'keine Vektor-Sammlung', ort: MONGO },
    { name: 'Textbausteine (nur Text)', anzahl: chunk?.dokumente ?? (a.vektoren ? 0 : null), bytes: chunk ? chunk.textBytes : (a.vektoren ? 0 : null), ohneGroesse: a.vektoren ? null : 'keine Vektor-Sammlung', ort: MONGO },
    { name: 'Embeddings', anzahl: embeddings, bytes: a.vektoren ? v.embeddingBytes : null, ohneGroesse: a.vektoren ? null : 'keine Vektor-Sammlung', ort: MONGO },
    { name: 'Indizes', anzahl: null, bytes: indexBytes, ohneGroesse: indexBytes === null ? 'kein Schnappschuss' : null, ort: MONGO },
    { name: 'Vektor-Suchindex', anzahl: null, bytes: null, ohneGroesse: 'nicht messbar', ort: 'Suchdienst der Datenbank, außerhalb der Sammlung' },
  ]
}
