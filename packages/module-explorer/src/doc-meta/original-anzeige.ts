/**
 * Was die Detailansicht zum Original und zur Fundstelle zeigt (Welle Q2,
 * Konzept v6 §2). Ohne React und ohne Locale, fuer Buch- und Sitzungsansicht
 * und den Kopf des Galerie-Overlays gleich.
 *
 * - `original_display` steht in `docMetaJson`, sobald er nicht `copy` ist
 *   (Ingest, `wendeOriginaleAufLesersichtAn`). Fehlt er, gilt `copy`: die
 *   Ansicht bleibt wie vor Q2.
 * - `link`: Link zum Original beim Herausgeber (`original_url`).
 * - `copy`: unsere Kopie steht wie bisher in `url`; hier kommt nichts dazu.
 * - `none`: kein Link zum Original.
 * - `url` bleibt in allen drei Faellen, was der Autor eingetragen hat: Eine
 *   Kopie schreibt der Ingest nur bei `copy` hinein.
 * - Die Fundstelle (`source`, `source_url`) steht immer, wenn bekannt.
 *
 * Ein unbekannter Wert kann nur aus einem Alt-Bestand kommen (der Ingest prueft
 * die Werte und bricht sonst ab). Er wird laut gemeldet und wie `none`
 * behandelt: lieber kein Link als einer, den niemand gewollt hat.
 */

export const ORIGINAL_DISPLAY_WERTE = ['link', 'copy', 'none'] as const
export type OriginalDisplayWert = (typeof ORIGINAL_DISPLAY_WERTE)[number]

export interface OriginalAnzeige {
  display: OriginalDisplayWert
  /** Link zum Original, nur bei `link` und bekannter Adresse. */
  originalUrl?: string
  /** Name der Fundstelle (`source`). */
  fundstelleName?: string
  /** Adresse der Fundstelle (`source_url`), nur http(s). */
  fundstelleUrl?: string
}

function text(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined
}

function adresse(v: unknown): string | undefined {
  const t = text(v)
  return t && /^https?:\/\//i.test(t) ? t : undefined
}

function leseDisplay(v: unknown): OriginalDisplayWert {
  if (v === undefined || v === null || v === '') return 'copy'
  if (typeof v === 'string' && (ORIGINAL_DISPLAY_WERTE as readonly string[]).includes(v)) return v as OriginalDisplayWert
  console.error(`[original-anzeige] Unbekannter Wert fuer original_display: ${JSON.stringify(v)} — es wird kein Link zum Original gezeigt.`)
  return 'none'
}

export function originalAnzeige(docMetaJson: Record<string, unknown>): OriginalAnzeige {
  const display = leseDisplay(docMetaJson.original_display)
  const originalUrl = display === 'link' ? adresse(docMetaJson.original_url) : undefined
  return {
    display,
    ...(originalUrl ? { originalUrl } : {}),
    ...(text(docMetaJson.source) ? { fundstelleName: text(docMetaJson.source) } : {}),
    ...(adresse(docMetaJson.source_url) ? { fundstelleUrl: adresse(docMetaJson.source_url) } : {}),
  }
}

/** Beschriftung der Fundstelle: Name, sonst der Host der Adresse. */
export function fundstelleBeschriftung(a: Pick<OriginalAnzeige, 'fundstelleName' | 'fundstelleUrl'>): string | undefined {
  if (a.fundstelleName) return a.fundstelleName
  if (!a.fundstelleUrl) return undefined
  try {
    return new URL(a.fundstelleUrl).host
  } catch {
    return a.fundstelleUrl
  }
}
