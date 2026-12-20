/**
 * Befunde zu Original und Anzeige fuer `seite_pruefen` (Welle Q2, Konzept v6 §2:
 * „Befunde im Ingest-Ergebnis und in `seite_pruefen`“). Rein, ohne Datenbank.
 *
 * - Library: `process_only` + `copy` als Vorgabe ist ein Widerspruch.
 * - Seite: aus dem Meta-Dokument. `docMetaJson` traegt das Frontmatter der
 *   Datei (also eine Ueberschreibung) und `original_display`, sobald er nicht
 *   `copy` ist. Bei Freigabe `intern` fehlt `original_url` mit Absicht (O-Q6);
 *   dann ist „link ohne Adresse“ kein Befund.
 */

import { originalBefunde, widerspruchBefund } from './ablage-entscheidung'
import { originalEinstellungen, OriginalEinstellungFehler, type OriginalLibraryConfig } from './originale'

/** Ungueltige Werte werden als Befund genannt, nicht geworfen: die Pruefung soll alle Seiten zeigen. */
function befundeOderFehler(arbeit: () => string[]): string[] {
  try {
    return arbeit()
  } catch (fehler) {
    if (fehler instanceof OriginalEinstellungFehler) return [fehler.message]
    throw fehler
  }
}

/** Widerspruch in der Vorgabe der Library. „link ohne original_url“ gilt je Datei, nicht hier. */
export function originaleBefundeDerLibrary(libraryConfig: OriginalLibraryConfig | undefined): string[] {
  return befundeOderFehler(() => {
    const b = widerspruchBefund(originalEinstellungen({ libraryConfig, frontmatter: [], wo: 'Library' }))
    return b ? [b] : []
  })
}

/** Befunde einer veroeffentlichten Seite aus ihrem Meta-Dokument. */
export function originaleBefundeDerSeite(args: {
  libraryConfig: OriginalLibraryConfig | undefined
  docMetaJson: Record<string, unknown> | undefined
  wo: string
}): string[] {
  const meta = args.docMetaJson ?? {}
  const url = typeof meta.original_url === 'string' && meta.original_url.trim() !== '' ? meta.original_url.trim() : null
  const intern = typeof meta.freigabe === 'string' && meta.freigabe !== 'oeffentlich'
  return befundeOderFehler(() => {
    const einstellungen = originalEinstellungen({ libraryConfig: args.libraryConfig, frontmatter: [meta], wo: args.wo })
    // Bei intern fehlt original_url mit Absicht (O-Q6): dann nur der Widerspruch.
    if (intern && !url) {
      const b = widerspruchBefund(einstellungen)
      return b ? [b] : []
    }
    return originalBefunde({ einstellungen, originalUrl: url })
  })
}
