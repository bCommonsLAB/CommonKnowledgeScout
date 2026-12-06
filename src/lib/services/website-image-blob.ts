/**
 * @fileoverview Website-Bilder im oeffentlichen Blob (B3).
 *
 * @description
 * Derselbe Weg wie `scripts/mirror-website-images-to-blob.ts`, als Dienst:
 * Blob-Konvention `<container>/<libraryId>/website/images/<dateiname>`,
 * Container-Default `knowledgescout` (bewusst getrennt von der
 * Ingest-Pipeline). Die URLs sind anonym lesbar — genau das braucht die
 * Landingpage (Contract website-landingpage §5).
 *
 * Seit Welle O2 ueber die Medienablage (`createWebsiteMediaStore`): im Modus
 * `KS_MEDIA_MODE=lokal` liegen die Bilder im Ordner der App, die Adresse ist
 * dann relativ (`/api/media/<libraryId>/website/images/<name>`).
 *
 * @module services
 */

import { createWebsiteMediaStore } from '@/lib/media/create-media-store'
import type { MediaStore } from '@/lib/media/media-store'

export const BILD_CONTENT_TYPES: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
}

/** Content-Type nach Dateiendung — `null` = kein bekanntes Bildformat. */
export function bildContentType(dateiname: string): string | null {
  const ext = (dateiname.split('.').pop() || '').toLowerCase()
  return BILD_CONTENT_TYPES[ext] ?? null
}

export interface WebsiteBildZiel {
  store: MediaStore
  containerName: string
  prefix: string
}

/**
 * Ablage der Website-Bilder einer Library. Im Modus `azure` ist ein fehlender
 * Schluessel ein Fehler mit Namen der Variable — kein stiller Rueckfall auf lokale Pfade.
 */
export function websiteBildZiel(libraryId: string): WebsiteBildZiel {
  const store = createWebsiteMediaStore()
  return { store, containerName: store.containerName, prefix: `${libraryId}/website/images` }
}

export function websiteBildUrl(ziel: WebsiteBildZiel, dateiname: string): string {
  return ziel.store.getBlobUrl(`${ziel.prefix}/${dateiname}`)
}

export interface BildVeroeffentlichung {
  dateiname: string
  url: string
  bytes: number
  /** true = Blob existierte schon und wurde NICHT ueberschrieben. */
  vorhanden: boolean
}

/** Legt ein Bild im Blob ab; bei vorhandenem Namen nur mit `ueberschreiben`. */
export async function veroeffentlicheWebsiteBild(args: {
  ziel: WebsiteBildZiel
  dateiname: string
  buffer: Buffer
  ueberschreiben: boolean
}): Promise<BildVeroeffentlichung> {
  const { ziel, dateiname, buffer, ueberschreiben } = args
  const contentType = bildContentType(dateiname)
  if (!contentType) throw new Error(`"${dateiname}" hat kein bekanntes Bildformat (${Object.keys(BILD_CONTENT_TYPES).join(', ')})`)
  const pfad = `${ziel.prefix}/${dateiname}`
  const url = websiteBildUrl(ziel, dateiname)
  if (!ueberschreiben && (await ziel.store.exists(pfad))) {
    return { dateiname, url, bytes: buffer.length, vorhanden: true }
  }
  await ziel.store.uploadBuffer(pfad, buffer, contentType, { cacheControl: 'public, max-age=31536000' })
  return { dateiname, url, bytes: buffer.length, vorhanden: false }
}

/** Alle Website-Bilder der Library im Blob, mit URL und Groesse. */
export async function listeWebsiteBilder(ziel: WebsiteBildZiel): Promise<Array<{ dateiname: string; url: string; bytes: number }>> {
  const bilder: Array<{ dateiname: string; url: string; bytes: number }> = []
  for await (const blob of ziel.store.listFlat(`${ziel.prefix}/`)) {
    const dateiname = blob.name.slice(ziel.prefix.length + 1)
    if (!dateiname) continue
    bilder.push({ dateiname, url: websiteBildUrl(ziel, dateiname), bytes: blob.size })
  }
  return bilder
}
