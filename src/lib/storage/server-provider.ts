/**
 * @fileoverview Server Provider Helper - Server-side Storage Provider Creation
 *
 * @description
 * Helper function for creating storage providers in server-side contexts (API routes).
 * Handles library loading, factory configuration, and provider validation. Ensures
 * proper user email and base URL configuration for server-to-server operations.
 *
 * Bei `library.type === 'local'` wird zusaetzlich aufgeloest, ob der aufrufende
 * User Owner oder Co-Creator ist:
 * - Owner verwendet `library.path` und schreibt (idempotent) den Identitaets-
 *   Marker (`.knowledgescout/library.json`).
 * - Co-Creator MUSS einen `localPathOverride` in seiner Mitgliedschaft haben;
 *   der Marker wird gelesen und gegen die `libraryId` validiert.
 *
 * Siehe docs/per-user-storage-path-analyse.md (Variante A).
 *
 * @module storage
 *
 * @exports
 * - getServerProvider: Creates and validates a storage provider for server-side use
 *
 * @usedIn
 * - src/app/api: API routes use this helper for server-side storage access
 * - src/lib/external-jobs: External jobs use server providers
 *
 * @dependencies
 * - @/lib/storage/storage-factory: Storage provider factory
 * - @/lib/services/library-service: Library service for loading libraries
 * - @/lib/storage/library-identity: Identity-Marker fuer geteilte local-Libraries
 * - @/lib/storage/folder-identity: Kennung aus Marker oder Library-Datei (ADR 0015)
 * - @/lib/env: Environment helpers for base URL
 */

import 'server-only'
import { getServerStorageFactory } from '@/lib/storage/storage-factory-server';
import type { StorageProvider } from '@/lib/storage/types';
import { LibraryService } from '@/lib/services/library-service';
import { getSelfBaseUrl } from '../env'
import { ArchivGesperrtFehler, istArchivGesperrt } from '@/lib/repositories/library-feldpflege';
import { getMember } from '@/lib/repositories/library-members-repo';
import { describeValidationFailure } from '@/lib/storage/library-identity';
import { ensureOwnerFolderIdentity, validateFolderIdentity } from '@/lib/storage/folder-identity';
import { toFactoryLibrary } from '@/lib/storage-connections/library-storage';
import type { Library } from '@/types/library';

/**
 * Erstellt einen Storage-Provider fuer serverseitige API-Routen.
 *
 * Ablauf:
 * 1. Zuerst in eigenen Libraries des Users suchen
 * 2. Falls nicht gefunden: Library owner-unabhaengig laden und Co-Creator-Rolle pruefen
 *    (ermoeglicht kollaboratives Arbeiten auf derselben libraryId)
 * 3. Bei `library.type === 'local'`: effektiven Pfad bestimmen (Owner: lib.path,
 *    Co-Creator: member.localPathOverride) und Identitaets-Marker pruefen
 *    bzw. schreiben
 */
export async function getServerProvider(userEmail: string, libraryId: string): Promise<StorageProvider> {
  const baseUrl = getSelfBaseUrl();
  const libraryService = LibraryService.getInstance();

  // 1) Eigene Libraries pruefen (Standard-Fall)
  let lib: Library | null = null;
  let isOwner = false;
  const ownLibraries = await libraryService.getUserLibraries(userEmail);
  const ownLib = ownLibraries.find(l => l.id === libraryId) || null;
  if (ownLib) {
    lib = ownLib;
    isOwner = true;
  }

  // 2) Fallback: Library owner-unabhaengig laden + geteilten Zugang pruefen.
  // Der Provider dient Lese- UND Schreibrouten; geprueft wird hier nur, ob die
  // Person die Library LESEN darf (`getLibrary`: Mitglied jeder Rolle oder
  // freigegebene Zugriffsanfrage) — so wie bis E14 (07.12.2026), damals
  // versteckt in `isCoCreatorOrOwner`. Schreibrechte je Handlung pruefen die
  // Routen bzw. die Pruefstelle aus ADR 0011 (offen, an den Owner gemeldet).
  if (!lib) {
    const vorhanden = await libraryService.getLibraryById(libraryId);
    if (!vorhanden) {
      throw new Error('Library nicht gefunden');
    }

    lib = await libraryService.getLibrary(userEmail, libraryId);
    if (!lib) {
      throw new Error('Keine Berechtigung fuer diese Library');
    }
    // Zusatz „Feldpflege“: Diese Person aendert Felder in der Galerie, Dateien bleiben zu.
    if (await istArchivGesperrt(libraryId, userEmail)) throw new ArchivGesperrtFehler();
  }

  // 3) Effektiven Pfad bestimmen + Identitaets-Marker handhaben.
  // Nur fuer lokale Libraries relevant; remote Backends (OneDrive, Nextcloud, GDrive)
  // sind user-unabhaengig erreichbar und brauchen weder Override noch Marker.
  // Welle H3b: Bei „Dateien bei den Helfern“ gilt der Ordner dieses Rechners
  // (nach Kennungspruefung); an der Web-Instanz wirft die Aufloesung laut.
  const effectivePath = lib.type === 'local'
    ? await resolveLocalPathAndEnsureMarker({ lib, userEmail, isOwner })
    : lib.type === 'helfer'
      ? await (await import('@/lib/verbindung/helfer-ordner')).helferOrdnerFuerZugriff(lib.id)
      : lib.path;

  // Server-Kontext: Erstellt direkte Provider (z.B. WebDAV)
  // statt HTTP-Proxies, die eine Clerk-Session benoetigen wuerden.
  const factory = getServerStorageFactory();
  factory.setApiBaseUrl(baseUrl);
  factory.setUserEmail(userEmail);
  // nextcloud/onedrive: Zugangsdaten kommen aus der Speicher-Verbindung des
  // Besitzers (Teil A); fehlt die Bindung, wirft toFactoryLibrary mit Verweis
  // auf das Migrationsskript — kein Rueckfall auf Altfelder.
  factory.setLibraries([await toFactoryLibrary(lib, effectivePath, isOwner ? userEmail : undefined)]);

  // Kein pauschales clearProvider mehr: der Factory-Cache ist fingerabdruck-bewusst
  // (Verbindungs-Id und -Stand plus Pfad/Kontext; bei local Typ/Pfad/Config).
  // Eine geaenderte Verbindung oder ein anderer effektiver Pfad (Co-Creator-
  // Override) weichen im Key ab und erzwingen automatisch einen Neubau;
  // Unveraendertes wird ueber den ganzen Batch wiederverwendet.
  const provider = await factory.getProvider(lib.id);

  // Stelle sicher, dass userEmail im Provider gesetzt ist (fuer Token-Loading)
  if ('setUserEmail' in provider && typeof provider.setUserEmail === 'function') {
    (provider as unknown as { setUserEmail?: (e: string) => void }).setUserEmail?.(userEmail);
  }

  const validation = await provider.validateConfiguration();
  if (!validation.isValid) throw new Error(validation.error || 'Ungueltige Provider-Konfiguration');
  return provider;
}

/**
 * Bestimmt den effektiven lokalen Pfad fuer den aktuellen User und stellt
 * sicher, dass der Identitaets-Marker korrekt ist.
 *
 * Owner:
 *  - Pfad = `lib.path`
 *  - Marker wird idempotent geschrieben, falls noch nicht vorhanden
 *  - Wenn Verzeichnis bereits einen Marker einer ANDEREN Library enthaelt:
 *    Hard-Fail (verhindert versehentliches Ueberschreiben)
 *
 * Co-Creator:
 *  - Pfad = `member.localPathOverride` (Pflichtfeld bei `local`-Libraries)
 *  - Marker wird gelesen und gegen `lib.id` validiert; Mismatch ist Hard-Fail
 *
 * Beide Faelle laufen serverseitig (Node fs), daher direkter Datei-Zugriff.
 */
async function resolveLocalPathAndEnsureMarker(args: {
  lib: Library;
  userEmail: string;
  isOwner: boolean;
}): Promise<string> {
  const { lib, userEmail, isOwner } = args;

  if (isOwner) {
    if (!lib.path || lib.path.trim().length === 0) {
      throw new Error('Library hat keinen Speicherpfad konfiguriert.');
    }

    // Owner-Email zum Anreichern des Markers ermitteln (informativ, nicht
    // sicherheitsrelevant). Bei mehreren MongoDB-Eintraegen mit derselben
    // Library-ID gibt findOwnerEmailForLibraryId den ersten Treffer zurueck.
    const libraryService = LibraryService.getInstance();
    const ownerEmail = (await libraryService.findOwnerEmailForLibraryId(lib.id)) ?? userEmail;

    // Idempotent: Wenn Marker existiert und passt, passiert nichts; ein
    // fremder Marker wirft mit klarem Fehlertext. Liegt die Library-Datei
    // nach ADR 0015 im Ordner, traegt sie die Kennung (folder-identity.ts).
    await ensureOwnerFolderIdentity(lib.path, {
      libraryId: lib.id,
      label: lib.label,
      ownerEmail,
    });
    return lib.path;
  }

  // Co-Creator: Override laden (Pflichtfeld bei local).
  const member = await getMember(lib.id, userEmail);
  const override = member?.localPathOverride?.trim();
  if (!override) {
    throw new Error(
      'Fuer diese geteilte Library ist kein lokaler Pfad konfiguriert. ' +
      'Bitte den Owner um eine neue Einladung bitten und im Annahme-Dialog ' +
      'das lokale Sync-Verzeichnis auswaehlen.'
    );
  }

  const result = await validateFolderIdentity(override, lib.id);
  if (!result.ok) {
    // Hard-Fail laut Architektur-Entscheidung: keine Soft-Warnung.
    throw new Error(describeValidationFailure(result));
  }
  return override;
}
