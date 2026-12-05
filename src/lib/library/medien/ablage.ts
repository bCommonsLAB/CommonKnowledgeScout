/**
 * @fileoverview Wo ein Medium einer Library in der Medienablage liegt (ADR 0015, Stufe 2).
 *
 * @description
 * Website-Bilder: Website-Ablage, `<libraryId>/website/images/...`
 * (`website-image-blob.ts`). Bilder mit Bereich (`books`/`sessions`): Ablage
 * der Ingest-Medien ohne Library-Konfiguration, wie die Route `upload-image`,
 * `<bereinigte libraryId>/<bereich>/...` (`AzureStorageService`).
 *
 * @module library/medien
 */

import { createMediaStore, createWebsiteMediaStore } from '@/lib/media/create-media-store'
import type { MediaStore } from '@/lib/media/media-store'
import type { StorageConfig } from '@/types/library'
import { ablageFuer, libraryTeilBereinigt } from './adressen'

export interface MedienAblage {
  store: MediaStore
  /** Pfad in der Ablage. */
  ablagePfad: string
}

/**
 * Ablagen je Lauf nur einmal oeffnen. `config` = Einstellungen der Library, wie
 * beim Ingest: Eine eigene Ablage (`ingestionStorage.useCustomConfig`) gilt
 * auch hier; Website-Bilder liegen immer in der Ablage der Instanz.
 */
export function medienAblagen(config: StorageConfig | undefined): (pfad: string, libraryId: string) => MedienAblage {
  let website: MediaStore | null = null
  let medien: MediaStore | null = null
  return (pfad, libraryId) => {
    if (ablageFuer(pfad) === 'website') {
      website ??= createWebsiteMediaStore()
      return { store: website, ablagePfad: `${libraryId}/${pfad}` }
    }
    medien ??= createMediaStore(config)
    return { store: medien, ablagePfad: `${libraryTeilBereinigt(libraryId)}/${pfad}` }
  }
}
