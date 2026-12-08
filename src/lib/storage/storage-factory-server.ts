/**
 * @fileoverview Server-Teil der Speicher-Fabrik (Welle L6).
 *
 * @description
 * Die `StorageFactory` selbst liegt auch im Browser-Code (Speicher-Kontext).
 * Alles, was nur auf dem Server laufen darf — Dateisystem, WebDAV, die
 * OneDrive-Zugangsdaten aus der Datenbank, die Inbox mit ihrer Medienablage —,
 * steht deshalb hier und nicht in der Fabrik. Server-Code holt die Fabrik
 * ueber `getServerStorageFactory()`; erst damit kennt sie diese Treiber.
 *
 * `server-only` laesst den Build scheitern, sobald Browser-Code diese Datei
 * erreicht. Die Treiber laden weiter erst bei Bedarf (`import()`), damit ein
 * Server, der nur lokale Libraries hat, WebDAV und Azure nie laedt.
 *
 * @module storage
 */

import 'server-only'

import type { StorageConfig } from '@/types/library'
import { StorageFactory, type FactoryLibrary, type ServerStorageDrivers } from './storage-factory'

interface NextcloudZugang {
  webdavUrl?: string
  username?: string
  appPassword?: string
}

/** Treiber des Servers, wie sie die Fabrik vor Welle L6 selbst nachlud. */
export const serverStorageDrivers: ServerStorageDrivers = {
  async local(path: string) {
    const { FileSystemProvider } = await import('./filesystem-provider')
    return new FileSystemProvider(path)
  },

  async oneDriveTokenStore(userEmail: string, libraryId: string) {
    const { createDbTokenStore } = await import('./onedrive/token-db')
    return createDbTokenStore(userEmail, libraryId)
  },

  async nextcloud(library: FactoryLibrary) {
    const nc = (library.config as Record<string, unknown> | undefined)?.nextcloud as NextcloudZugang | undefined
    const missing: string[] = []
    if (!nc?.webdavUrl) missing.push('webdavUrl')
    if (!nc?.username) missing.push('username')
    if (!nc?.appPassword) missing.push('appPassword')
    if (!nc || !nc.webdavUrl || !nc.username || !nc.appPassword) {
      throw new Error(
        `Nextcloud-Zugangsdaten unvollständig (${missing.join(', ')}). ` +
        `Die Library liegt auf einer Speicher-Verbindung; bitte unter Mein Konto → Speicher-Verbindungen prüfen.`
      )
    }
    const { NextcloudProvider } = await import('./nextcloud-provider')
    // library.path als Basispfad (analog zum OneDrive-/Filesystem-Provider)
    return new NextcloudProvider(nc.webdavUrl, nc.username, nc.appPassword, library.id, library.path)
  },

  async inbox(library: FactoryLibrary) {
    // Ablage nach KS_MEDIA_MODE (Welle O2): Azure Blob oder Ordner auf dem Geraet.
    const { InboxBlobProvider } = await import('./inbox/inbox-blob-provider')
    const { createMediaStore } = await import('@/lib/media/create-media-store')
    const inboxConfig = (library.config as unknown as StorageConfig | undefined) ?? null
    return new InboxBlobProvider(library.id, createMediaStore(inboxConfig))
  },

  async helfer(library: FactoryLibrary) {
    // Welle H3b: Der Pfad im Steckbrief der Web-Instanz gilt hier nicht; der
    // Ordner kommt aus der Verbindungsdatei dieses Rechners und nur nach
    // bestandener Kennungspruefung. Ohne Bruecke (Web-Instanz) wirft er laut.
    const { helferOrdnerFuerZugriff } = await import('@/lib/verbindung/helfer-ordner')
    const ordner = await helferOrdnerFuerZugriff(library.id)
    const { FileSystemProvider } = await import('./filesystem-provider')
    return new FileSystemProvider(ordner)
  },
}

/**
 * Die Fabrik im Server-Kontext: direkte Provider (Dateisystem, WebDAV) statt
 * HTTP-Proxies, weil Server-zu-Server-Aufrufe keine Anmelde-Sitzung haben.
 */
export function getServerStorageFactory(): StorageFactory {
  const factory = StorageFactory.getInstance()
  factory.setServerDrivers(serverStorageDrivers)
  return factory
}
