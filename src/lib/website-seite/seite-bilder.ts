/**
 * @fileoverview Bilder einer Website-Seite: welche stehen im oeffentlichen Blob,
 * welche fehlen (Welle BR4).
 *
 * @description
 * Eine Website-Seite traegt ihre Bilder als anonyme Blob-Adressen
 * (`<libraryId>/website/images/<name>`, Contract website-landingpage §5).
 * Diese Datei liest sie aus Markdown und `hero_image` und gleicht sie mit dem
 * Blob und dem Ordner `web/images/` des Library-Storage ab. Reine Abgleich-
 * Logik; Blob und Storage kommen als Funktionen herein (testbar, kein I/O hier).
 *
 * @module website-seite
 */

import { bildUrls } from '@/lib/mcp/website-pruefung'

/** Stand eines Bildes der Seite. */
export type BildStand = 'im-blob' | 'fehlt-im-blob'

export interface SeitenBild {
  /** Dateiname im Blob (und in `web/images/`). */
  name: string
  stand: BildStand
  /** Nur bei `fehlt-im-blob`: liegt die Datei in `web/images/` und kann veroeffentlicht werden? */
  imStorage?: boolean
}

/**
 * Namen aller Bilder der Seite, die auf den Blob DIESER Library zeigen.
 * `praefix` ist die Adresse des Blob-Ordners mit abschliessendem `/`.
 * Fremde Adressen (andere Hosts) und relative Pfade gehoeren nicht hierher —
 * die nennt `pruefeMarkdownDokument` als Warnung.
 */
export function blobBildNamen(markdown: string, heroImage: unknown, praefix: string): string[] {
  const kandidaten = [...bildUrls(markdown), ...(typeof heroImage === 'string' && heroImage ? [heroImage] : [])]
  const namen = new Set<string>()
  for (const url of kandidaten) {
    if (!url.startsWith(praefix)) continue
    const rest = url.slice(praefix.length).split(/[?#]/)[0]
    if (rest) namen.add(decodeURIComponent(rest))
  }
  return [...namen]
}

/** Gleicht die Namen mit dem Blob ab; `imStorageVorhanden` kennt `web/images/` (nur fuer fehlende gefragt). */
export function bilderStand(namen: string[], imBlob: ReadonlySet<string>, imStorageVorhanden: ReadonlySet<string>): SeitenBild[] {
  return namen.map((name) =>
    imBlob.has(name)
      ? { name, stand: 'im-blob' as const }
      : { name, stand: 'fehlt-im-blob' as const, imStorage: imStorageVorhanden.has(name) },
  )
}
