/**
 * Freigaben im Speicher lesen und als letzten Stand ablegen. Nur auf Anstoss
 * einer Person (Knopf oder Oeffnen der Seite), nie im Hintergrund. Gefragt wird
 * immer mit der Verbindung des Owners.
 */

import 'server-only'
import { createHash } from 'crypto'
import { getSelfBaseUrl } from '@/lib/env'
import { ersetzeZugriffsstand, vermerkeZugriffsfehler } from '@/lib/repositories/library-zugriffsstand-repo'
import { requiresStorageConnection, toFactoryLibrary } from '@/lib/storage-connections/library-storage'
import { getServerStorageFactory } from '@/lib/storage/storage-factory-server'
import { supportsZugriffe, type ZugriffeErgebnis, type ZugriffeNichtMoeglich } from '@/lib/storage/types'
import type { Library } from '@/types/library'

/** Dateien auf einem Rechner: Dort gibt es keine Freigaben, die man fragen koennte. */
export const AUF_RECHNER: ZugriffeNichtMoeglich = { art: 'nicht_moeglich', speicher: 'rechner', grund: 'rechner' }

/** Libraries ohne Speicher-Verbindung liegen auf einem Rechner; der ist von hier oft gar nicht erreichbar. */
export const liegtAufRechner = (library: Library): boolean => !requiresStorageConnection(library.type)

/** Aendert sich mit Speicher, Verbindung oder Ordner; enthaelt nichts Lesbares. */
export function ortVon(library: Library): string {
  return createHash('sha256').update(JSON.stringify([library.type, library.storageConnectionId ?? null, library.path ?? ''])).digest('hex')
}

const laufend = new Map<string, Promise<void>>()

/** Druecken mehrere gleichzeitig, laeuft eine Pruefung fuer alle. */
export function pruefeZugriffe(library: Library, owner: string): Promise<void> {
  const schluessel = `${library.id}:${ortVon(library)}`
  const schon = laufend.get(schluessel)
  if (schon) return schon
  const lauf = pruefe(library, owner).finally(() => laufend.delete(schluessel))
  laufend.set(schluessel, lauf)
  return lauf
}

async function pruefe(library: Library, owner: string): Promise<void> {
  const ort = ortVon(library)
  let ergebnis: ZugriffeErgebnis
  try {
    ergebnis = await lies(library, owner)
  } catch (error) {
    // Ohne Text des Fehlers: Er kann Konto und Adresse der Verbindung nennen.
    console.error('[zugriffe] Pruefung gescheitert:', { libraryId: library.id, fehler: error instanceof Error ? error.name : typeof error })
    await vermerkeZugriffsfehler(library.id, ort, { grund: 'nicht_erreichbar', speicher: null })
    return
  }
  if (ergebnis.art === 'fehler') await vermerkeZugriffsfehler(library.id, ort, { grund: ergebnis.grund, speicher: ergebnis.speicher })
  else await ersetzeZugriffsstand(library.id, ort, ergebnis)
}

async function lies(library: Library, owner: string): Promise<ZugriffeErgebnis> {
  const factory = getServerStorageFactory()
  factory.setApiBaseUrl(getSelfBaseUrl())
  factory.setUserEmail(owner)
  factory.setLibraries([await toFactoryLibrary(library, library.path, owner)])
  const provider = await factory.getProvider(library.id)
  if ('setUserEmail' in provider && typeof provider.setUserEmail === 'function') provider.setUserEmail(owner)
  if (!supportsZugriffe(provider)) throw new Error(`Speicher ${provider.name} kann Freigaben nicht lesen`)
  return provider.liesZugriffe()
}
