/**
 * @fileoverview Content-Type einer abgelegten Datei (Welle O2: aus
 * `azure-storage-service.ts` hierher, weil beide Ablagen ihn brauchen).
 *
 * Ein bekannter MIME-Typ gewinnt; sonst die Endung. Unbekannte Endungen werden
 * NICHT als Bild etikettiert: Bis zum 23.09.2026 lieferte die Tabelle fuer
 * alles Unbekannte `image/jpeg` — PDF-Anhaenge lagen so mit Bild-Etikett im
 * Blob-Speicher, und Browser zeigten sie nicht als PDF an (Befund
 * commoning-methods, Library AECED).
 *
 * @module media
 */

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  pdf: 'application/pdf',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  webm: 'video/webm',
  md: 'text/markdown',
  txt: 'text/plain',
  json: 'application/json',
}

export function blobContentType(extension: string, mimeType?: string): string {
  const mime = mimeType?.trim().toLowerCase()
  if (mime && mime.includes('/') && mime !== 'application/octet-stream') return mime
  const ext = extension.replace(/^\./, '').toLowerCase()
  return CONTENT_TYPES[ext] ?? 'application/octet-stream'
}

/** Content-Type nach dem Dateinamen (Endung nach dem letzten Punkt). */
export function contentTypeForName(name: string): string {
  const base = name.slice(name.lastIndexOf('/') + 1)
  const dot = base.lastIndexOf('.')
  return blobContentType(dot >= 0 ? base.slice(dot + 1) : '')
}
