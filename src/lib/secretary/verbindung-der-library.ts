/**
 * @fileoverview Wirksame Secretary-Verbindung einer Library (Adresse + Schluessel).
 *
 * Befund Desktop-Funktionstest 14.12.2026 (F1): Transkription und Transformation
 * nutzten die in der Library gespeicherte Verbindung (`resolveLibrarySecretaryConfig`),
 * Einbettung (Index) und Chat-Antwort lasen nur die Umgebung. In der Desktop-App
 * gibt es keine Umgebungs-Verbindung — Publizieren brach mit
 * „SECRETARY_SERVICE_URL nicht konfiguriert" ab, obwohl die Library eine hatte.
 *
 * Diese Funktion bildet die Verbindung so, wie die Start-Route sie fuer Auftraege
 * bildet: eigene Verbindung der Library, wenn eingeschaltet und mit Adresse,
 * sonst die der Umgebung. Fehlt beides, bleibt `baseUrl` leer — die Aufrufer
 * werfen dann laut (kein stiller Ersatz).
 */
import { getSecretaryConfig } from '@/lib/env'
import { resolveLibrarySecretaryConfig, type LibraryLikeForSecretaryConfig } from '@/lib/external-jobs/secretary-url'

export interface SecretaryVerbindung {
  /** Basis-Adresse inkl. `/api`, ohne abschliessenden Schraegstrich; leer = keine. */
  baseUrl: string
  apiKey: string | undefined
  quelle: 'library-custom' | 'env'
}

export function secretaryVerbindungDerLibrary(library: LibraryLikeForSecretaryConfig | null | undefined): SecretaryVerbindung {
  const aufgeloest = resolveLibrarySecretaryConfig(library)
  const env = getSecretaryConfig()
  if (aufgeloest.source === 'library-custom') {
    return {
      baseUrl: (aufgeloest.override.overrideBaseUrl ?? '').trim().replace(/\/+$/, ''),
      // Ohne eigenen Schluessel gilt der der Umgebung — so verfaehrt auch die Start-Route.
      apiKey: aufgeloest.override.overrideApiKey || env.apiKey,
      quelle: 'library-custom',
    }
  }
  return { baseUrl: env.baseUrl, apiKey: env.apiKey, quelle: 'env' }
}
