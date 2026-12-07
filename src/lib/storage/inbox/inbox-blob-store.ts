/**
 * @fileoverview Vertrag fuer den Low-Level-Blob-Zugriff des Inbox-Providers.
 *
 * @description
 * Seit Welle O2 ist die Inbox-Schnittstelle die allgemeine Medienablage
 * (`src/lib/media/media-store.ts`); diese Namen bleiben fuer den Inbox-Provider
 * und seine Tests. Die Trennung Provider (StorageProvider-Semantik, virtuelle
 * Ordner) / Store (reine Blatt-Operationen) erlaubt Unit-Tests des Providers
 * mit einem In-Memory-Fake ohne echte Azure-Verbindung.
 *
 * @module storage/inbox
 */

import 'server-only'

export type {
  MediaStore as InboxBlobStore,
  MediaEntry as InboxBlobEntry,
  MediaListing as InboxBlobListing,
} from '@/lib/media/media-store';
