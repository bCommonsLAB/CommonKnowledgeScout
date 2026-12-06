/**
 * @fileoverview Einbettung aus einer Embedding-Datei statt aus dem Einbettungs-Dienst (ADR 0015, Stufe 2).
 *
 * @description
 * `bibliothek_aus_verzeichnis` baut den Index ohne Embedding-Aufruf: Die
 * Abschnitte und Vektoren stehen in der Datei `emb-<anbieter>-<modell>.bin`
 * im Twin-Ordner (`docs/contracts/embedding-datei-format.md`). Diese Funktion
 * macht daraus genau das, was der Ingest sonst vom Dienst bekommt
 * (`NormalizedChunk`s und den Dokument-Vektor). Alles Weitere — Meta-Dokument,
 * Facetten, Bilder, Seiten — laeuft im Ingest unveraendert.
 *
 * Kapitel-Vektoren (`kapitel`) gibt sie gesondert zurueck; der Ingest legt sie
 * nur in diesem Weg an (der heutige Ingest bettet keine Kapitel ein, der
 * Altbestand traegt sie aus `upsert-file`).
 *
 * Reine Funktion. Was der Ingest nicht wiederherstellen kann, wird abgewiesen
 * statt still ausgelassen.
 *
 * @module ingestion
 */

import type { NormalizedChunk } from '@/lib/chat/rag-embeddings'
import type { EmbeddingAbschnitt, EmbeddingDatei } from '@/lib/library/embeddings/format'

export interface VorberechneteEinbettung {
  /** Woher die Vektoren stammen (fuer Log und Trace), z. B. der Dateiname. */
  herkunft: string
  modell: string
  dimension: number
  /** Textabschnitte in der Reihenfolge der Datei. */
  chunks: NormalizedChunk[]
  /** Vektor fuer das ganze Dokument; null = die Datei traegt keinen (wie ein Ingest, dessen Dokument-Vektor scheiterte). */
  dokumentVektor: number[] | null
  /** Kapitel-Vektoren (`kind: chapterSummary`) in der Reihenfolge der Datei; leer, wenn die Datei keine traegt. */
  kapitel: VorberechnetesKapitel[]
}

export interface VorberechnetesKapitel {
  chapterId: string
  text: string
  embedding: number[]
  /** Angaben des Kapitels aus `felder` (chapterTitle, chapterOrder, startChunk, endChunk, keywords), unveraendert. */
  felder: Record<string, unknown>
}

export class EinbettungNichtUebernehmbar extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EinbettungNichtUebernehmbar'
  }
}

/** Kapitel-Eintrag → Kapitel-Vektor. Die Kennung `kapitel-<chapterId>` muss zu `felder.chapterId` passen. */
function alsKapitel(abschnitt: EmbeddingAbschnitt, vektor: number[]): VorberechnetesKapitel {
  const { chapterId, ...felder } = abschnitt.felder ?? {}
  if (typeof chapterId !== 'string' || abschnitt.id !== `kapitel-${chapterId}`) {
    throw new EinbettungNichtUebernehmbar(`Kapitel "${abschnitt.id}" ohne passende chapterId in felder — Dokument neu einbetten`)
  }
  if (abschnitt.text === undefined) throw new EinbettungNichtUebernehmbar(`Kapitel "${abschnitt.id}" ohne Text`)
  return { chapterId, text: abschnitt.text, embedding: vektor, felder }
}

/** Embedding-Datei → Einbettung fuer den Ingest. Wirft bei Eintraegen, die der Ingest nicht wiederherstellen kann. */
export function einbettungAusDatei(datei: EmbeddingDatei, herkunft: string): VorberechneteEinbettung {
  const chunks: NormalizedChunk[] = []
  const kapitel: VorberechnetesKapitel[] = []
  let dokumentVektor: number[] | null = null
  datei.kopf.abschnitte.forEach((abschnitt, i) => {
    const vektor = datei.vektoren[i]
    if (abschnitt.art === 'dokument') {
      if (dokumentVektor) throw new EinbettungNichtUebernehmbar('Mehr als ein Dokument-Vektor in der Datei')
      dokumentVektor = vektor
      return
    }
    if (abschnitt.art === 'kapitel') {
      kapitel.push(alsKapitel(abschnitt, vektor))
      return
    }
    const index = Number(abschnitt.id)
    if (!Number.isInteger(index) || index < 0) {
      throw new EinbettungNichtUebernehmbar(`Abschnitt-id "${abschnitt.id}" ist keine laufende Nummer`)
    }
    const metadata: Record<string, unknown> = { ...(abschnitt.felder ?? {}) }
    // Die Seite steht in der Datei; ohne den Anhang der verbundenen Quellen liesse sie sich nicht neu berechnen.
    if (abschnitt.seite !== undefined) metadata.page = abschnitt.seite
    chunks.push({
      text: abschnitt.text ?? '',
      index,
      embedding: vektor,
      headingContext: abschnitt.ueberschrift ?? null,
      startChar: abschnitt.start ?? null,
      endChar: abschnitt.ende ?? null,
      metadata,
    })
  })
  if (chunks.length === 0) throw new EinbettungNichtUebernehmbar('Die Datei traegt keinen Textabschnitt')
  return { herkunft, modell: datei.kopf.modell, dimension: datei.kopf.dimension, chunks, dokumentVektor, kapitel }
}
