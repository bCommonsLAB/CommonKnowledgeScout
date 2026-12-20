/**
 * Originale ablegen und zeigen (Konzept v6 §2, Welle Q2; Owner-Entscheide O-Q1, O-Q2, O-Q7).
 *
 * Zwei Einstellungen, getrennt von der Freigabe:
 * - `original_storage` — `keep` (lokal behalten) · `process_only` (nur verarbeiten);
 *   wirkt bei der Erschliessung.
 * - `original_display` — `link` (Link zum Original) · `copy` (unsere Kopie) ·
 *   `none` (nichts); wirkt beim Veroeffentlichen.
 *
 * Die Library gibt die Vorgabe (`config.originalStorage` / `config.originalDisplay`,
 * Stufe `einrichten`), jede Datei darf im Frontmatter abweichen, strenger wie
 * lockerer (`original_storage` / `original_display`, Stufe `mitgestalten`).
 * Ohne beides gilt die dokumentierte Vorgabe `keep` und `copy`: das Verhalten
 * vor Q2. Ein unbekannter Wert ist immer ein Fehler (`no-silent-fallbacks`).
 *
 * Rein und ohne Server-Abhaengigkeit: Einstellungen, Bruecke, Pipeline und
 * Anzeige lesen dieselben Regeln. Die Upload-Entscheidung steht in
 * `ablage-entscheidung.ts`.
 */

export const ORIGINAL_STORAGE_WERTE = ['keep', 'process_only'] as const
export const ORIGINAL_DISPLAY_WERTE = ['link', 'copy', 'none'] as const

export type OriginalStorage = (typeof ORIGINAL_STORAGE_WERTE)[number]
export type OriginalDisplay = (typeof ORIGINAL_DISPLAY_WERTE)[number]

/** Felder im Frontmatter des Traegers (flach, snake_case). */
export const ORIGINAL_STORAGE_FELD = 'original_storage'
export const ORIGINAL_DISPLAY_FELD = 'original_display'

/** Dokumentierte Vorgabe ohne Einstellung: das Verhalten vor Q2 (Konzept v6 §2). */
export const ORIGINAL_STORAGE_VORGABE: OriginalStorage = 'keep'
export const ORIGINAL_DISPLAY_VORGABE: OriginalDisplay = 'copy'

/** Woher der geltende Wert stammt — Datei vor Library vor Vorgabe. */
export type EinstellungHerkunft = 'datei' | 'library' | 'vorgabe'

export interface GeltenderWert<T> {
  wert: T
  herkunft: EinstellungHerkunft
}

export interface OriginalEinstellungen {
  storage: GeltenderWert<OriginalStorage>
  display: GeltenderWert<OriginalDisplay>
}

/** Fehler bei einem unbekannten oder widerspruechlichen Wert. */
export class OriginalEinstellungFehler extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'OriginalEinstellungFehler'
  }
}

export function istOriginalStorage(wert: unknown): wert is OriginalStorage {
  return typeof wert === 'string' && (ORIGINAL_STORAGE_WERTE as readonly string[]).includes(wert)
}

export function istOriginalDisplay(wert: unknown): wert is OriginalDisplay {
  return typeof wert === 'string' && (ORIGINAL_DISPLAY_WERTE as readonly string[]).includes(wert)
}

function leer(wert: unknown): boolean {
  return wert === undefined || wert === null || wert === ''
}

export function leseOriginalStorage(wert: unknown, wo: string): OriginalStorage {
  if (istOriginalStorage(wert)) return wert
  throw new OriginalEinstellungFehler(
    `Unbekannter Wert ${JSON.stringify(wert)} fuer original_storage in ${wo}; erlaubt sind ${ORIGINAL_STORAGE_WERTE.join(', ')}.`,
  )
}

export function leseOriginalDisplay(wert: unknown, wo: string): OriginalDisplay {
  if (istOriginalDisplay(wert)) return wert
  throw new OriginalEinstellungFehler(
    `Unbekannter Wert ${JSON.stringify(wert)} fuer original_display in ${wo}; erlaubt sind ${ORIGINAL_DISPLAY_WERTE.join(', ')}.`,
  )
}

/** Library-Konfiguration, wie sie gespeichert ist (ein unbekannter Wert bleibt sichtbar). */
export interface OriginalLibraryConfig {
  originalStorage?: unknown
  originalDisplay?: unknown
}

/**
 * Prueft die Library-Werte beim Speichern und beim Lesen von `library.json`.
 * Fehlt ein Wert, ist das erlaubt (Vorgabe); ein vorhandener unbekannter ist ein Fehler.
 */
export function pruefeOriginalLibraryConfig(config: OriginalLibraryConfig | undefined | null, wo: string): void {
  if (!leer(config?.originalStorage)) leseOriginalStorage(config?.originalStorage, `${wo}.originalStorage`)
  if (!leer(config?.originalDisplay)) leseOriginalDisplay(config?.originalDisplay, `${wo}.originalDisplay`)
}

/**
 * Wert einer Einstellung aus mehreren Frontmattern derselben Datei (Traeger,
 * Transkript, Transformation). Widersprechen sie sich, ist das ein Fehler —
 * kein stilles Waehlen eines der Werte.
 */
function ausFrontmattern<T>(
  frontmatter: ReadonlyArray<Record<string, unknown>>,
  feld: string,
  lese: (wert: unknown, wo: string) => T,
  wo: string,
): T | undefined {
  const werte = new Set<T>()
  for (const fm of frontmatter) {
    if (!leer(fm[feld])) werte.add(lese(fm[feld], `${feld} von ${wo}`))
  }
  if (werte.size > 1) {
    throw new OriginalEinstellungFehler(`${feld} von ${wo} widerspricht sich (${[...werte].join(' / ')}) — einen Wert setzen.`)
  }
  return werte.size === 1 ? [...werte][0] : undefined
}

/**
 * Geltende Einstellungen einer Datei: Datei vor Library vor Vorgabe, mit Herkunft.
 * `wo` nennt die Datei in Fehlermeldungen.
 */
export function originalEinstellungen(args: {
  libraryConfig: OriginalLibraryConfig | undefined | null
  frontmatter: ReadonlyArray<Record<string, unknown>>
  wo: string
}): OriginalEinstellungen {
  const { libraryConfig: lib, frontmatter, wo } = args
  const storageDatei = ausFrontmattern(frontmatter, ORIGINAL_STORAGE_FELD, leseOriginalStorage, wo)
  const displayDatei = ausFrontmattern(frontmatter, ORIGINAL_DISPLAY_FELD, leseOriginalDisplay, wo)
  const storage: GeltenderWert<OriginalStorage> = storageDatei !== undefined
    ? { wert: storageDatei, herkunft: 'datei' }
    : !leer(lib?.originalStorage)
      ? { wert: leseOriginalStorage(lib?.originalStorage, 'config.originalStorage der Library'), herkunft: 'library' }
      : { wert: ORIGINAL_STORAGE_VORGABE, herkunft: 'vorgabe' }
  const display: GeltenderWert<OriginalDisplay> = displayDatei !== undefined
    ? { wert: displayDatei, herkunft: 'datei' }
    : !leer(lib?.originalDisplay)
      ? { wert: leseOriginalDisplay(lib?.originalDisplay, 'config.originalDisplay der Library'), herkunft: 'library' }
      : { wert: ORIGINAL_DISPLAY_VORGABE, herkunft: 'vorgabe' }
  return { storage, display }
}

/** Anzeige-Texte der Werte (einfache Sprache, fuer Einstellungen und Bruecke). */
export const ORIGINAL_STORAGE_LABEL: Readonly<Record<OriginalStorage, string>> = {
  keep: 'Original behalten',
  process_only: 'Nur verarbeiten',
}

export const ORIGINAL_DISPLAY_LABEL: Readonly<Record<OriginalDisplay, string>> = {
  link: 'Link zum Original',
  copy: 'Unsere Kopie',
  none: 'Nichts zeigen',
}
