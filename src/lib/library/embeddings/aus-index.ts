/**
 * @fileoverview Embedding-Datei aus dem Stand des Index bauen (ADR 0015, Stufe 1).
 *
 * @description
 * Reine Funktionen: gespeicherte Vektoren einer Quelle → Kopf und Vektoren der
 * Datei. Kein Embedding-Aufruf. Der Bestand traegt weder das Modell noch den
 * Stand des Twins beim Einbetten; deshalb (Owner 05.12.2026):
 * - Modell und Dimension kommen aus der Library; jeder Vektor wird gegen die
 *   Dimension geprueft (Abweichung = nichts schreiben).
 * - Der Fingerabdruck des heutigen Twins kommt nur in den Kopf, wenn belegt
 *   ist, dass genau dieser Text eingebettet wurde ({@link belegeTwinStand}).
 *
 * @module library/embeddings
 */

import type { IndexVektor } from '@/lib/repositories/index-dokumente-repo'
import {
  EMBEDDING_DATEI_FORMAT, EMBEDDING_DATEI_VERSION, twinFingerabdruck,
  type AbschnittArt, type EmbeddingAbschnitt, type EmbeddingDatei,
} from './format'

/** Der Zahlentyp, in dem diese Anwendung schreibt (E10: halfvec). */
export const SCHREIB_ZAHLENTYP = 'float16' as const

const ART_JE_KIND: ReadonlyMap<string, AbschnittArt> = new Map([
  ['chunk', 'abschnitt'],
  ['chapterSummary', 'kapitel'],
  ['meta', 'dokument'],
])
const RANG: Record<AbschnittArt, number> = { abschnitt: 0, kapitel: 1, dokument: 2 }

export class EmbeddingNichtBaubar extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EmbeddingNichtBaubar'
  }
}

/** Kennung eines Kapitel-Vektors in der Datei: `kapitel-<chapterId>` (Kapitel tragen keinen chunkIndex). */
function kapitelId(vektor: IndexVektor): string {
  const chapterId = vektor.anhang.chapterId
  if (typeof chapterId !== 'string' || chapterId === '') throw new EmbeddingNichtBaubar('Kapitel-Vektor ohne chapterId im Index')
  return `kapitel-${chapterId}`
}

function alsAbschnitt(vektor: IndexVektor): EmbeddingAbschnitt {
  const art = ART_JE_KIND.get(vektor.kind)
  if (!art) throw new EmbeddingNichtBaubar(`Unbekannte Art eines Vektors im Index: "${vektor.kind}"`)
  if (art === 'dokument') return { id: 'dokument', art }
  if (art === 'abschnitt' && vektor.chunkIndex === null) throw new EmbeddingNichtBaubar(`Vektor der Art "${vektor.kind}" ohne chunkIndex`)
  const id = art === 'abschnitt' ? String(vektor.chunkIndex) : kapitelId(vektor)
  if (vektor.text === null) throw new EmbeddingNichtBaubar(`Abschnitt ${id} ohne Text im Index`)
  const abschnitt: EmbeddingAbschnitt = { id, art, text: vektor.text }
  if (vektor.startChar !== null) abschnitt.start = vektor.startChar
  if (vektor.endChar !== null) abschnitt.ende = vektor.endChar
  if (vektor.page !== null) abschnitt.seite = vektor.page
  if (vektor.headingContext !== null) abschnitt.ueberschrift = vektor.headingContext
  if (Object.keys(vektor.anhang).length > 0) abschnitt.felder = vektor.anhang
  return abschnitt
}

interface Paar { abschnitt: EmbeddingAbschnitt; vektor: IndexVektor }

/** Abschnitte nach chunkIndex, Kapitel nach chapterOrder; fehlt sie, zaehlt 0 und dann die id. */
function reihenfolge(p: Paar): number {
  const wert = p.abschnitt.art === 'kapitel' ? p.vektor.anhang.chapterOrder : p.vektor.chunkIndex
  return typeof wert === 'number' ? wert : 0
}

function vergleicheId(a: Paar, b: Paar): number {
  return a.abschnitt.id < b.abschnitt.id ? -1 : a.abschnitt.id > b.abschnitt.id ? 1 : 0
}

export function baueEmbeddingDateiAusIndex(args: {
  vektoren: IndexVektor[]
  anbieter: string
  modell: string
  dimension: number
  twin: { vorlage: string; sprache: string; markdown: string }
  jetzt?: Date
}): EmbeddingDatei {
  if (args.vektoren.length === 0) throw new EmbeddingNichtBaubar('Keine Vektoren im Index')
  const paare = args.vektoren.map((vektor) => ({ abschnitt: alsAbschnitt(vektor), vektor }))
  for (const { abschnitt, vektor } of paare) {
    if (vektor.embedding.length !== args.dimension) {
      throw new EmbeddingNichtBaubar(
        `Abschnitt "${abschnitt.id}" hat ${vektor.embedding.length} Werte, die Library nennt Dimension ${args.dimension} — Modell der Library passt nicht zum Bestand`,
      )
    }
  }
  paare.sort((a, b) => RANG[a.abschnitt.art] - RANG[b.abschnitt.art] || reihenfolge(a) - reihenfolge(b) || vergleicheId(a, b))
  return {
    kopf: {
      format: EMBEDDING_DATEI_FORMAT,
      formatVersion: EMBEDDING_DATEI_VERSION,
      geschriebenAm: (args.jetzt ?? new Date()).toISOString(),
      anbieter: args.anbieter,
      modell: args.modell,
      dimension: args.dimension,
      zahlentyp: SCHREIB_ZAHLENTYP,
      twin: {
        art: 'transformation', vorlage: args.twin.vorlage, sprache: args.twin.sprache,
        fingerabdruck: twinFingerabdruck(args.twin.markdown),
      },
      abschnitte: paare.map((p) => p.abschnitt),
    },
    vektoren: paare.map((p) => p.vektor.embedding),
  }
}

export type TwinBeleg = 'zeitstempel' | 'textvergleich' | 'vorhandene-datei'

/** Linkziele ausblenden: Der Ingest schreibt Bild- und PDF-Adressen um, der Text bleibt. */
function ohneLinkziele(markdown: string): string {
  return markdown
    .replace(/^﻿?---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\]\([^)\n]*\)/g, ']()')
    .replace(/\b(src|href)="[^"\n]*"/g, '$1=""')
    .trim()
}

/**
 * Belegt, dass der heutige Text des Twins der eingebettete ist. Reihenfolge:
 * eine vorhandene Embedding-Datei mit demselben Fingerabdruck; der Twin ist
 * nicht juenger als der Ingest; der beim Ingest abgelegte Body stimmt (ohne
 * Linkziele) mit dem Twin ueberein. `null` = nicht belegbar.
 */
export async function belegeTwinStand(args: {
  twinMarkdown: string
  twinUpdatedAt: string
  upsertedAt: string | null
  /** Fingerabdruck im Kopf einer schon vorhandenen Datei desselben Modells. */
  fingerabdruckVorhanden: string | null
  /** Laedt `docMetaJson.markdown` nur, wenn die billigeren Belege nicht reichen. */
  ladeIndexMarkdown: () => Promise<string | null>
}): Promise<TwinBeleg | null> {
  if (args.fingerabdruckVorhanden === twinFingerabdruck(args.twinMarkdown)) return 'vorhandene-datei'
  const twinZeit = Date.parse(args.twinUpdatedAt)
  const ingestZeit = args.upsertedAt === null ? Number.NaN : Date.parse(args.upsertedAt)
  if (Number.isFinite(twinZeit) && Number.isFinite(ingestZeit) && twinZeit <= ingestZeit) return 'zeitstempel'
  const indexMarkdown = await args.ladeIndexMarkdown()
  return indexMarkdown !== null && ohneLinkziele(indexMarkdown) === ohneLinkziele(args.twinMarkdown) ? 'textvergleich' : null
}
