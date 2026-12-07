/**
 * @fileoverview Daten der Fern-Route, die Web-Instanz und App teilen (Welle O4).
 *
 * Ohne Importe: Beide Seiten pruefen hier, was ueber die Leitung geht. Eine
 * Antwort in falscher Form ist ein Fehler, keine leere Liste.
 */

export const FERN_ROLLEN = ['owner', 'co-creator', 'reader'] as const
export type FernRolle = (typeof FERN_ROLLEN)[number]

/** Eine Library der Person an der Web-Instanz: nur, was die Liste braucht. */
export interface FernLibrary {
  id: string
  label: string
  rolle: FernRolle
}

function istFernLibrary(roh: unknown): roh is FernLibrary {
  if (roh === null || typeof roh !== 'object') return false
  const { id, label, rolle } = roh as Record<string, unknown>
  return typeof id === 'string' && id !== '' && typeof label === 'string' && FERN_ROLLEN.includes(rolle as FernRolle)
}

/** Antwort auf `libraries.meine`; wirft bei falscher Form. */
export function parseFernLibraries(roh: unknown): FernLibrary[] {
  const liste = (roh as { libraries?: unknown } | null)?.libraries
  if (!Array.isArray(liste) || !liste.every(istFernLibrary)) {
    throw new Error('Antwort der Web-Instanz auf „libraries.meine“ hat eine unbekannte Form.')
  }
  return liste.map(({ id, label, rolle }) => ({ id, label, rolle }))
}
