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
 * Reine Funktion. Was der Ingest nicht wiederherstellen kann, wird abgewiesen
 * statt still ausgelassen.
 *
 * @module ingestion
 */

import type { NormalizedChunk } from '@/lib/chat/rag-embeddings'
import type { EmbeddingDatei } from '@/lib/library/embeddings/format'

export interface VorberechneteEinbettung {
  /** Woher die Vektoren stammen (fuer Log und Trace), z. B. der Dateiname. */
  herkunft: string
  modell: string
  dimension: number
  /** Textabschnitte in der Reihenfolge der Datei. */
  chunks: NormalizedChunk[]
  /** Vektor fuer das ganze Dokument; null = die Datei traegt keinen (wie ein Ingest, dessen Dokument-Vektor scheiterte). */
  dokumentVektor: number[] | null
}

export class EinbettungNichtUebernehmbar extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EinbettungNichtUebernehmbar'
  }
}

/** Embedding-Datei → Einbettung fuer den Ingest. Wirft bei Eintraegen, die der Ingest nicht wiederherstellen kann. */
export function einbettungAusDatei(datei: EmbeddingDatei, herkunft: string): VorberechneteEinbettung {
  const chunks: NormalizedChunk[] = []
  let dokumentVektor: number[] | null = null
  datei.kopf.abschnitte.forEach((abschnitt, i) => {
    const vektor = datei.vektoren[i]
    if (abschnitt.art === 'dokument') {
      if (dokumentVektor) throw new EinbettungNichtUebernehmbar('Mehr als ein Dokument-Vektor in der Datei')
      dokumentVektor = vektor
      return
    }
    if (abschnitt.art === 'kapitel') {
      // Der heutige Ingest schreibt keine Kapitel-Vektoren; ein Aufbau koennte sie nicht wiederherstellen.
      throw new EinbettungNichtUebernehmbar(`Abschnitt "${abschnitt.id}" ist ein Kapitel-Vektor — beim Aufbau nicht unterstuetzt, Dokument neu einbetten`)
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
  return { herkunft, modell: datei.kopf.modell, dimension: datei.kopf.dimension, chunks, dokumentVektor }
}
