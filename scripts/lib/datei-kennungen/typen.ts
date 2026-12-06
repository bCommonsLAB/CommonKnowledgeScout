/**
 * @fileoverview Datenformat der Kennungs-Messung (Z2, Zielbild Betriebsarten).
 *
 * Eine Messdatei haelt je Datei und Ordner die Kennung, wie sie der
 * `FileSystemProvider` vergibt, plus die Bestandteile, aus denen der Provider
 * sie bildet. Pfade stehen nur als Hash darin, Namen nie im Klartext.
 */

export const MESS_FORMAT = 'datei-kennungen-messung/1'

export type Art = 'datei' | 'ordner'

/** Bestandteile so, wie `generateFileId` sie in den Hash gibt (Zeiten in ganzen ms). */
export interface Bestandteile {
  /** Kurzer Hash des Namens (der Name geht in die Kennung ein, steht aber nicht im Klartext hier). */
  nameHash: string
  groesse: number
  mtimeMs: number
  /** Aenderungszeit des Eintrags (`stats.ctime`), NICHT die Erstellzeit. */
  ctimeMs: number
  /** Erstellzeit (`stats.birthtime`). Geht NICHT in die Kennung ein, steht nur zur Info da. */
  birthtimeMs: number
  /** `String(stats.ino)`, genau wie im Provider (bei Ordnern nur zur Info). */
  inode: string
  /** Kurzer Hash der ersten 4 KB; null bei leerer Datei und bei Ordnern. */
  kopfHash4k: string | null
}

export interface MessEintrag {
  /** Kurzer Hash des relativen Pfads (mit `/` getrennt). */
  pfadHash: string
  /** Dateiendung in Kleinbuchstaben, z. B. `.pdf`; `''` ohne, `(andere)` bei ungewoehnlicher Endung. */
  endung: string
  art: Art
  /** Kennung, wie sie `FileSystemProvider.listItemsById` liefert. */
  kennung: string
  bestandteile: Bestandteile
}

export interface MessFehler {
  pfadHash: string
  endung: string
  art: Art | 'unbekannt'
  grund: string
}

export interface MessDatei {
  format: typeof MESS_FORMAT
  label: string
  gemessenAm: string
  plattform: string
  maxDateien: number
  /** true, wenn die Obergrenze erreicht wurde und die Messung unvollstaendig ist. */
  abgeschnitten: boolean
  eintraege: MessEintrag[]
  fehler: MessFehler[]
}

export const BESTANDTEIL_NAMEN: ReadonlyArray<keyof Bestandteile> = [
  'nameHash', 'groesse', 'mtimeMs', 'ctimeMs', 'birthtimeMs', 'inode', 'kopfHash4k',
]

/** Welche Bestandteile der Provider je Art wirklich in die Kennung hasht. */
export const IN_KENNUNG: Record<Art, ReadonlySet<keyof Bestandteile>> = {
  datei: new Set<keyof Bestandteile>(['nameHash', 'groesse', 'mtimeMs', 'ctimeMs', 'inode', 'kopfHash4k']),
  ordner: new Set<keyof Bestandteile>(['nameHash', 'groesse', 'mtimeMs', 'ctimeMs']),
}
