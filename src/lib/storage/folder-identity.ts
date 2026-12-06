/**
 * @fileoverview Kennung eines lokalen Library-Ordners — alter Marker ODER Library-Datei.
 *
 * @description
 * Unter `.knowledgescout/library.json` liegen zwei Formate:
 *  - der Identity-Marker (`library-identity.ts`, `schemaVersion` + `libraryId`),
 *    den der lokale Speicher beim ersten Zugriff des Owners anlegt;
 *  - die Library-Datei nach ADR 0015 (`format: "knowledgescout.library"`,
 *    Kennung in `library.id`), die den Marker ersetzt, sobald die Library
 *    ihren Bestand in den Ordner schreibt.
 *
 * Beide tragen die Kennung der Library. Dieses Modul liest sie aus beiden
 * Formaten, damit der lokale Speicher einen Ordner mit Library-Datei nicht
 * als „ungueltiger Marker" abweist.
 *
 * Owner und Library-Datei mit FREMDER Kennung: Der Zugriff bleibt moeglich.
 * Den Schutz traegt hier `src/lib/library/library-datei.ts` — die Datei wird
 * nie ueberschrieben (Stand `fremd`), uebernommen nur ausdruecklich mit
 * `bibliothek_aus_verzeichnis`. Ohne Lesezugriff liesse sich beides nicht
 * melden. Der alte Marker mit fremder Kennung bleibt ein harter Abbruch.
 *
 * @module storage
 */

import { promises as fs } from 'node:fs';
import * as pathLib from 'node:path';
import {
  IDENTITY_DIR_NAME,
  IDENTITY_FILE_NAME,
  validateIdentityMarker,
  writeIdentityMarker,
  type IdentityMarker,
  type IdentityValidationResult,
} from '@/lib/storage/library-identity';

/** `format`-Wert der Library-Datei (Contract `docs/contracts/library-datei-format.md`). */
const LIBRARY_FILE_FORMAT = 'knowledgescout.library';

/** Was unter `.knowledgescout/library.json` liegt. */
export type FolderIdentityFile =
  | { kind: 'missing' }
  /** Alter Marker oder unbekannter Inhalt — `library-identity.ts` prueft ihn. */
  | { kind: 'marker' }
  /** Library-Datei; `libraryId` ist `null`, wenn `library.id` fehlt (Datei nicht lesbar). */
  | { kind: 'library-file'; libraryId: string | null };

export type FolderIdentityFailure = Exclude<IdentityValidationResult, { ok: true }>;
export type FolderIdentityResult = { ok: true } | FolderIdentityFailure;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Stellt fest, welches Format die Datei hat. Entscheidet nur ueber `format`;
 * kein JSON und alles ohne `format` gilt als Marker und wird dort mit
 * klarem Fehler abgewiesen. Lesefehler ausser „fehlt" werden gereicht.
 */
export async function readFolderIdentityFile(rootPath: string): Promise<FolderIdentityFile> {
  const filePath = pathLib.join(rootPath, IDENTITY_DIR_NAME, IDENTITY_FILE_NAME);
  let raw: string;
  try {
    raw = await fs.readFile(filePath, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return { kind: 'missing' };
    throw new Error(
      `Library-Kennung konnte nicht gelesen werden (${filePath}): ${err instanceof Error ? err.message : String(err)}`
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Kein JSON: Der Marker-Leser meldet das mit Pfad und Ursache.
    return { kind: 'marker' };
  }
  if (!isRecord(parsed) || parsed.format !== LIBRARY_FILE_FORMAT) return { kind: 'marker' };
  const library = parsed.library;
  const id = isRecord(library) && typeof library.id === 'string' ? library.id.trim() : '';
  return { kind: 'library-file', libraryId: id === '' ? null : id };
}

/**
 * Owner-Zugriff: Liegt eine Library-Datei im Ordner, traegt sie die Kennung —
 * es wird kein Marker geschrieben (auch nicht bei fremder Kennung, siehe
 * Dateikopf). Sonst wie bisher: Marker idempotent anlegen, fremder Marker wirft.
 */
export async function ensureOwnerFolderIdentity(
  rootPath: string,
  marker: Pick<IdentityMarker, 'libraryId' | 'label' | 'ownerEmail'>
): Promise<void> {
  const file = await readFolderIdentityFile(rootPath);
  if (file.kind === 'library-file') return;
  await writeIdentityMarker(rootPath, marker);
}

/**
 * Co-Creator-Zugriff: Die Kennung im Ordner muss zur Library passen — egal,
 * in welchem der beiden Formate sie steht. Abweichung ist ein harter Fehler.
 */
export async function validateFolderIdentity(
  rootPath: string,
  expectedLibraryId: string
): Promise<FolderIdentityResult> {
  let file: FolderIdentityFile;
  try {
    file = await readFolderIdentityFile(rootPath);
  } catch (err) {
    return { ok: false, reason: 'unreadable', rootPath, error: err instanceof Error ? err.message : String(err) };
  }
  if (file.kind !== 'library-file') {
    const result = await validateIdentityMarker(rootPath, expectedLibraryId);
    return result.ok ? { ok: true } : result;
  }
  if (file.libraryId === null) {
    return { ok: false, reason: 'invalid-schema', rootPath, details: 'Library-Datei ohne library.id' };
  }
  if (file.libraryId !== expectedLibraryId) {
    return { ok: false, reason: 'mismatch', rootPath, expectedLibraryId, actualLibraryId: file.libraryId };
  }
  return { ok: true };
}
