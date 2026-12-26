/**
 * @fileoverview Kennung einer Datei im lokalen Ordner einer Library (Welle H3b).
 *
 * Die Datei-Route des lokalen Speichers (`/api/storage/filesystem`) bildet die
 * Kennung einer Datei als Base64 des Pfads relativ zum Library-Ordner, mit
 * `/` als Trenner. Diese Kennung tragen Twins und Index, wenn eine Datei
 * ueber das Archiv gewaehlt wurde. Der `FileSystemProvider` nimmt sie an
 * (`findPathById`), bildet beim Auflisten aber eine eigene aus Name, Groesse,
 * Zeiten, Inode und Dateianfang.
 *
 * Hier steht die Pfad-Kennung an EINER Stelle, damit die Route und die
 * Kennungspruefung der Helfer (`kennungs-stichprobe.ts`) dieselbe bilden.
 * Keine Abhaengigkeit von Node-Modulen ausser `Buffer`.
 */

/** Kennung aus einem relativen Pfad (Trenner `/`, ohne fuehrenden oder abschliessenden Trenner). */
export function kennungAusRelativemPfad(relativerPfad: string): string {
  if (relativerPfad === '') return 'root'
  return Buffer.from(relativerPfad).toString('base64')
}

/**
 * Relativer Pfad aus einer Kennung, aber nur, wenn die Kennung genau so aus
 * diesem Pfad entstanden ist (Hin und zurueck gleich). Eine Kennung anderer
 * Bauart (Hash des Providers, Twin-Kennung, andere Speicher) ergibt `null`,
 * ebenso ein Pfad, der mit einem Teil `..` aus dem Ordner fuehrt.
 */
export function relativerPfadAusKennung(kennung: string): string | null {
  if (kennung === 'root' || kennung.length < 4 || kennung.length % 4 !== 0) return null
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(kennung)) return null
  const pfad = Buffer.from(kennung, 'base64').toString('utf8')
  if (pfad === '' || pfad.includes('\0')) return null
  if (pfad.startsWith('/') || pfad.endsWith('/') || pfad.split('/').some((t) => t === '' || t === '.' || t === '..')) return null
  return kennungAusRelativemPfad(pfad) === kennung ? pfad : null
}
