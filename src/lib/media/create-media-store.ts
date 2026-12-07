/**
 * @fileoverview Einstieg in die Medienablage (Welle O2): waehlt nach
 * `KS_MEDIA_MODE` die Umsetzung. Einzige Stelle, an der Aufrufer zwischen
 * Azure und lokaler Ablage unterscheiden — sie selbst fragen den Modus nicht ab.
 *
 * Zwei Ablagen, wie bisher getrennt:
 * - Ingest/Inbox (`createMediaStore`): Container aus der Library-Konfiguration
 *   (`ingestionStorage.useCustomConfig`) oder der Prozess-Umgebung.
 * - Website-Bilder (`createWebsiteMediaStore`): immer Prozess-Umgebung,
 *   Container-Default `knowledgescout` (bewusst getrennt von der Ingest-Pipeline).
 *
 * Im Modus `lokal` liegen beide im selben Ordner (`KS_MEDIA_DIR`); die Pfade
 * unterscheiden sich ohnehin nach Bereich (`{library}/website/images/...`).
 *
 * @module media
 */

import 'server-only'
import { resolveAzureStorageConfig } from '@/lib/config/azure-storage'
import type { StorageConfig } from '@/types/library'
import { AzureMediaStore } from './azure-media-store'
import { LOCAL_CONTAINER_NAME, LocalMediaStore } from './local-media-store'
import type { MediaStore } from './media-store'
import { getMediaDir, getMediaMode, type MediaMode } from './mode'

/** Eingerichtete Medienablage einer Library (Gegenstueck zur frueheren Azure-Konfiguration). */
export interface MediaConfig {
  mode: MediaMode
  /** Azure-Container bzw. `lokal`; wird an `AzureStorageService`-Methoden durchgereicht. */
  containerName: string
}

/**
 * Ist fuer diese Library eine Medienablage eingerichtet? `null` = nein (nur im
 * Modus `azure` moeglich, wenn weder Library noch Server einen Container nennen).
 * Wirft, wenn der Modus fehlt oder `lokal` ohne `KS_MEDIA_DIR` gesetzt ist.
 */
export function resolveMediaConfig(libraryConfig?: StorageConfig | null): MediaConfig | null {
  const mode = getMediaMode()
  switch (mode) {
    case 'azure': {
      const azure = resolveAzureStorageConfig(libraryConfig ?? undefined)
      return azure ? { mode, containerName: azure.containerName } : null
    }
    case 'lokal':
      getMediaDir() // Pflicht im lokalen Modus: fehlt er, laut scheitern
      return { mode, containerName: LOCAL_CONTAINER_NAME }
  }
}

/** Medienablage fuer Ingest-Medien und Inbox einer Library. */
export function createMediaStore(libraryConfig?: StorageConfig | null): MediaStore {
  const mode = getMediaMode()
  switch (mode) {
    case 'azure': {
      const azure = resolveAzureStorageConfig(libraryConfig ?? undefined)
      return new AzureMediaStore(
        azure ? { connectionString: azure.connectionString, containerName: azure.containerName, baseUrl: azure.baseUrl } : null,
      )
    }
    case 'lokal':
      return new LocalMediaStore(getMediaDir())
  }
}

/**
 * Medienablage fuer oeffentliche Website-Bilder (Logo, Hintergrund, Seitenbilder).
 * Im Modus `azure` ist ein fehlender Connection String ein Fehler mit Namen der
 * Variable — kein stiller Rueckfall auf lokale Pfade.
 */
export function createWebsiteMediaStore(): MediaStore {
  const mode = getMediaMode()
  switch (mode) {
    case 'azure': {
      const conn = process.env.AZURE_STORAGE_CONNECTION_STRING
      if (!conn) {
        throw new Error('AZURE_STORAGE_CONNECTION_STRING ist auf dem Server nicht gesetzt — Bilder koennen nicht veroeffentlicht werden')
      }
      // Container-Default wie bisher (Website-Bilder, Contract website-landingpage §5)
      const containerName = process.env.AZURE_STORAGE_CONTAINER_NAME || 'knowledgescout'
      return new AzureMediaStore({ connectionString: conn, containerName })
    }
    case 'lokal':
      return new LocalMediaStore(getMediaDir())
  }
}
