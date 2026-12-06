/**
 * Test-Double der Medienablage: Pfade im Arbeitsspeicher, Adresse `https://ablage/<pfad>`.
 */
import type { MediaStore } from '@/lib/media/media-store'

export interface AblageDouble extends Pick<MediaStore, 'containerName' | 'exists' | 'uploadBuffer' | 'downloadBuffer' | 'getBlobUrl'> {
  inhalt: Map<string, { buffer: Buffer; contentType: string }>
}

export function ablageDouble(name: string): AblageDouble {
  const inhalt = new Map<string, { buffer: Buffer; contentType: string }>()
  return {
    containerName: name,
    inhalt,
    async exists(pfad) { return inhalt.has(pfad) },
    async uploadBuffer(pfad, buffer, contentType) { inhalt.set(pfad, { buffer, contentType }) },
    async downloadBuffer(pfad) {
      const eintrag = inhalt.get(pfad)
      if (!eintrag) throw new Error(`nicht gefunden: ${pfad}`)
      return eintrag
    },
    getBlobUrl(pfad) { return `https://${name}/${pfad}` },
  }
}
