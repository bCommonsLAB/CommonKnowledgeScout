/**
 * @fileoverview Cover aus den Seitenbildern rechnen: eines PDFs selbst oder
 * der Quellen einer Sammeldatei (Welle J3, erweitert 12.12.2026).
 *
 * @description
 * Owner 11.10.2026: Bilder sind Sache der Pipeline, nicht des Modells. Fehlt
 * `coverImageUrl` im Frontmatter, nimmt der Ingest immer die ERSTE Seite
 * (Owner 12.12.2026: die Titelfolie bzw. der Umschlag ist das Cover; frueher
 * nahm die Folien-PDF Seite 2):
 * 1. das Dokument selbst, wenn es ein PDF mit Seitenbildern ist (Buch,
 *    Bericht, einzelnes PDF; `own_pdf`) — vorher blieb es aussen vor und der
 *    Ingest griff auf ein Bild aus dem Text (etwa ein Lizenz-Logo);
 * 2. sonst die Folien-PDF unter den Quellen der Sammeldatei — die erste
 *    PDF-Quelle in der Ordnung aus `quellen-fragmente.ts`, die nicht als
 *    Flyer erkannt wird;
 * 3. sonst den Flyer (Name mit flyer/einladung), sonst die erste PDF-Quelle
 *    ueberhaupt.
 * Ein erzeugtes Cover (Library-Einstellung `generateCoverImage`) entsteht in
 * der Template-Phase und steht dann schon im Frontmatter; es kommt hier nicht
 * vor. Ergebnis: `coverImageUrl` aus der page-render-Variante (hochaufloesend
 * fuer die Karte), `coverThumbnailUrl` aus der thumbnail-Variante, je mit
 * Rueckfall auf die andere. Herkunft wird mitgeliefert und landet im Trace
 * (`cover_source`), nie still.
 *
 * @module ingestion
 */

import { istFlyer, istPdf, ladeGeordneteQuellen, nachSeite, seitenbilder, type QuellenTwin } from '@/lib/ingestion/quellen-fragmente'

export type CoverQuelle = 'own_pdf' | 'slides' | 'flyer'

/** Klartext der Herkunft fuer das Job-Log. */
export const COVER_QUELLE_TEXT: Readonly<Record<CoverQuelle, string>> = {
  own_pdf: 'dem Dokument selbst',
  slides: 'den Folien',
  flyer: 'dem Flyer',
}

export interface CoverAusQuellen {
  coverImageUrl: string
  coverThumbnailUrl?: string
  /** Herkunft fuer Trace und Log. */
  quelle: CoverQuelle
  sourceId: string
  sourceName: string
  page: number
}

function coverVonTwin(q: QuellenTwin, page: number, quelle: CoverAusQuellen['quelle']): CoverAusQuellen | null {
  const coverImageUrl = nachSeite(q.fragments, page, 'page-render')
  if (!coverImageUrl) return null
  const thumb = nachSeite(q.fragments, page, 'thumbnail')
  return {
    coverImageUrl,
    ...(thumb && thumb !== coverImageUrl ? { coverThumbnailUrl: thumb } : {}),
    quelle, sourceId: q.sourceId, sourceName: q.sourceName, page,
  }
}

/**
 * Schalter `cover_from_sources` im Frontmatter (Vorlage oder Sammeldatei): `false` nimmt
 * KEIN Cover aus den Seitenbildern der Quellen. Bei einer Seite aus vielen gleichrangigen
 * PDFs (Befund: 19 Stellungnahmen) ist die zweite Seite irgendeiner Quelle kein Cover.
 * Fehlt das Feld, gilt wie bisher true. Ein anderer Wert ist ein Fehler, kein true.
 */
export function coverAusQuellenErlaubt(meta: Record<string, unknown>): boolean {
  const wert = meta['cover_from_sources']
  if (wert === undefined || wert === null || wert === '') return true
  if (wert === true || wert === 'true') return true
  if (wert === false || wert === 'false') return false
  throw new Error(`cover_from_sources: "${String(wert)}" ist weder true noch false`)
}

/**
 * true, wenn die Adresse ein Seitenbild einer Quelle der Sammeldatei ist — also ein Cover,
 * das ein frueherer Lauf aus den Quellen gerechnet hat. Die Template-Phase traegt ein
 * bestehendes Cover in die neue Transformation weiter; mit `cover_from_sources: false`
 * darf genau dieses nicht stehen bleiben. Ein von Hand gesetztes oder erzeugtes Cover
 * ist kein Seitenbild einer Quelle und bleibt.
 */
export function istCoverAusQuellen(url: string, quellen: QuellenTwin[]): boolean {
  const gesucht = url.trim()
  if (!gesucht) return false
  return quellen.some((q) => !q.eigener && q.fragments.some((f) => f.url === gesucht))
}

/**
 * Aufloesung eines Seitenbilds aus dem Twin-Ordner am Namen: `page_NNN.*` ist das
 * Seitenrendering (hoch), `preview_NNN.*` die kleine Vorschau. Anderes ist unbekannt —
 * gemeldet als solches, nicht geraten.
 */
export function coverAufloesung(name: string): 'hoch' | 'vorschau' | 'unbekannt' {
  if (/^page[_-]?\d+\./i.test(name)) return 'hoch'
  if (/^preview[_-]?\d+\./i.test(name)) return 'vorschau'
  return 'unbekannt'
}

/** Reine Auswahl auf einer bereits geordneten Quellenliste (testbar ohne Mongo). */
export function waehleCover(quellen: QuellenTwin[]): CoverAusQuellen | null {
  const eigenesPdf = quellen.find((q) => q.eigener && istPdf(q) && seitenbilder(q) > 0)
  if (eigenesPdf) {
    const cover = coverVonTwin(eigenesPdf, 1, 'own_pdf')
    if (cover) return cover
  }
  const pdfs = quellen.filter((q) => !q.eigener && istPdf(q) && seitenbilder(q) > 0)
  const folien = pdfs.find((q) => !istFlyer(q))
  if (folien) {
    const cover = coverVonTwin(folien, 1, 'slides')
    if (cover) return cover
  }
  const flyer = pdfs.find((q) => istFlyer(q)) ?? pdfs.find((q) => q !== folien)
  if (flyer) {
    const cover = coverVonTwin(flyer, 1, 'flyer')
    if (cover) return cover
  }
  return null
}

/** Cover aus dem eigenen PDF oder den Quellen-Twins der Sammeldatei; null, wenn kein PDF Seitenbilder hat. */
export async function coverAusQuellen(libraryId: string, fileId: string): Promise<CoverAusQuellen | null> {
  return waehleCover(await ladeGeordneteQuellen(libraryId, fileId))
}
