/**
 * @fileoverview Original und Fundstelle in der Lesersicht (Welle Q2-Sichtbarkeit).
 *
 * @description
 * Befund vor der Abnahme Q2 (20.12.2026): `dokument_lesen` zeigte weder den
 * Link zum Original noch die Fundstelle. Ob „Original öffnen“ und „Fundstelle“
 * auf der Seite erscheinen, konnte nur ein Mensch in der Galerie pruefen.
 *
 * Diese Datei rechnet aus dem Meta-Dokument mit DERSELBEN Regel wie Buch- und
 * Sitzungsansicht (`originalAnzeige` aus `@ks/module-explorer`), was der Leser
 * zum Original sieht. Reine Funktionen ohne Datenbank.
 *
 * - `anzeige`: geltender Wert von `original_display`; fehlt er im
 *   Meta-Dokument, gilt `copy` (der Ingest schreibt ihn nur, wenn er nicht
 *   `copy` ist).
 * - `originalOeffnen`: Adresse des Knopfs „Original öffnen“ (nur bei `link`).
 * - `url`: der Knopf zu `url` („PDF öffnen“ bei einer PDF-Adresse, sonst
 *   „Quelle öffnen“). Bei `copy` steht hier unsere Kopie, wenn der Ingest sie
 *   hochgeladen hat; ob er es getan hat, sagt `job_status` (`originale.pdf`).
 * - `fundstelle`: Beschriftung und Adresse, so wie die Ansicht sie zeigt; bei
 *   Freigabe `intern` fehlt die Adresse (O-Q6), der Name kann bleiben.
 *
 * @module mcp
 */

import { fundstelleBeschriftung, originalAnzeige } from '@ks/module-explorer'

export interface OriginalSicht {
  anzeige: 'link' | 'copy' | 'none'
  /** Knopf „Original öffnen“ (`original_url`), nur bei `link` und Adresse. */
  originalOeffnen: string | null
  /** Knopf zu `url`; `art: pdf` heisst „PDF öffnen“. */
  url: { adresse: string; art: 'pdf' | 'quelle' } | null
  /** Fundstelle (`source`, `source_url`); null, wenn keine bekannt ist. */
  fundstelle: { beschriftung: string; adresse: string | null } | null
}

function alsAdresse(wert: unknown): string | null {
  return typeof wert === 'string' && /^https?:\/\//i.test(wert.trim()) ? wert.trim() : null
}

/** PDF an der Endung des Pfads, wie die Buchansicht den Knopf beschriftet. */
function istPdfAdresse(adresse: string): boolean {
  try {
    return new URL(adresse).pathname.toLowerCase().endsWith('.pdf')
  } catch {
    return adresse.toLowerCase().split('?')[0].endsWith('.pdf')
  }
}

/** Was der Leser zum Original sieht, aus `docMetaJson`. */
export function originalSichtAusMeta(meta: Record<string, unknown>): OriginalSicht {
  const anzeige = originalAnzeige(meta)
  const beschriftung = fundstelleBeschriftung(anzeige)
  const url = alsAdresse(meta['url'])
  return {
    anzeige: anzeige.display,
    originalOeffnen: anzeige.originalUrl ?? null,
    url: url ? { adresse: url, art: istPdfAdresse(url) ? 'pdf' : 'quelle' } : null,
    fundstelle: beschriftung ? { beschriftung, adresse: anzeige.fundstelleUrl ?? null } : null,
  }
}

/** Kurzform je Zeile fuer `dokumente_auflisten` mit `lesersicht: true`. */
export function originalKurz(meta: Record<string, unknown>): { originalOeffnen: boolean; fundstelle: boolean } {
  const sicht = originalSichtAusMeta(meta)
  return { originalOeffnen: sicht.originalOeffnen !== null, fundstelle: sicht.fundstelle !== null }
}
