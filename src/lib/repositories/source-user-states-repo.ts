/**
 * @fileoverview Source-User-States Repository (Sterne und "nicht wichtig")
 *
 * @description
 * Fassade der Domaene `source_user_states` (Welle P3, Plan
 * `library-lebenszyklus` §11.7): per-User-Zustaende der Quellen. Die Daten
 * liegen je nach `KS_DB_MODE` in MongoDB oder PostgreSQL/PGlite;
 * Schnittstelle in `source-user-states-speicher.ts`.
 *
 * Berechtigung wird in den API-Routen geprueft (Owner + Co-Creator); das Repo
 * selbst macht keine Auth-Checks und vertraut dem Caller. Identitaet einer
 * Quelle: storage-agnostischer `fileId`-Schluessel.
 *
 * Die Galerie-Stages (`buildFavoriteLookupStages`) liegen in
 * `source-user-states-mongo.ts`; sie gehoeren zur Index-Abfrage (P6).
 *
 * @module repositories
 */

import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung';
import type { FavoriteVoter, SourceUserStateValue } from '@/types/source-user-state';
import { normalizeEmail } from '@/lib/auth/user-email';
import { mongoSterne } from './source-user-states-mongo';
import type { SterneSpeicher } from './source-user-states-speicher';
import { sqlSterne } from './source-user-states-sql';
import { webSterne } from './source-user-states-web';

/** Name der Mongo-Sammlung (Server-Werkzeuge: Instanzdaten, storage-remap). */
export { SOURCE_USER_STATES_COLLECTION } from './source-user-states-mongo';

/** Umsetzung fuer die Library: eigene Datenbank oder ihre Web-Instanz (Welle H2). */
export function sterneSpeicher(libraryId: string): Promise<SterneSpeicher> {
  return waehleUmsetzung({ mongodb: mongoSterne, postgres: sqlSterne, webInstanz: webSterne }, { libraryId });
}

/**
 * Liefert die fileIds, die ein bestimmter User in einer Library als
 * Favorit oder als "nicht wichtig" markiert hat.
 */
export async function getOwnStates(
  libraryId: string,
  userEmail: string,
): Promise<{ favorites: string[]; notImportant: string[] }> {
  if (!libraryId) throw new Error('getOwnStates: libraryId ist erforderlich');
  if (!userEmail) throw new Error('getOwnStates: userEmail ist erforderlich');
  const zustaende = await (await sterneSpeicher(libraryId)).eigeneZustaende(libraryId, normalizeEmail(userEmail));
  const favorites: string[] = [];
  const notImportant: string[] = [];
  for (const d of zustaende) {
    if (d.state === 'favorite') favorites.push(d.fileId);
    else if (d.state === 'not_important') notImportant.push(d.fileId);
  }
  return { favorites, notImportant };
}

/** Praktischer Helper fuer Sortier-/Filterlogik (z.B. nur eigene Favoriten). */
export async function listFavoriteFileIdsForUser(libraryId: string, userEmail: string): Promise<string[]> {
  const { favorites } = await getOwnStates(libraryId, userEmail);
  return favorites;
}

/**
 * Optionen beim Setzen eines States. `userDisplayName` wird zur Schreibzeit
 * eingefroren und beim Read-Pfad als Voter-Name verwendet. Ein Lazy-Backfill
 * zieht alle Eintraege desselben Users in derselben Library auf den Namen.
 */
export interface SetStateOptions {
  /** Bevorzugter Anzeigename des Users (siehe `getPreferredUserDisplayName`). */
  userDisplayName?: string;
}

/**
 * Setzt oder loescht den State fuer (libraryId, fileId, userEmail).
 * `state = null` loescht. Mit `userDisplayName` folgt der Lazy-Backfill
 * (auch beim Loeschen, damit andere Eintraege des Users aktuell bleiben).
 * Returnt den finalen State als Server-of-truth-Antwort.
 */
export async function setState(
  libraryId: string,
  fileId: string,
  userEmail: string,
  state: SourceUserStateValue | null,
  options: SetStateOptions = {},
): Promise<{ state: SourceUserStateValue | null }> {
  if (!libraryId || !fileId) throw new Error('setState: libraryId und fileId sind erforderlich');
  if (!userEmail) throw new Error('setState: userEmail ist erforderlich');
  const normalized = normalizeEmail(userEmail);
  const displayName = typeof options.userDisplayName === 'string' ? options.userDisplayName.trim() : '';
  const speicher = await sterneSpeicher(libraryId);

  if (state === null) await speicher.zustandLoeschen(libraryId, fileId, normalized);
  else await speicher.zustandSetzen(libraryId, fileId, normalized, state, new Date(), displayName || undefined);

  if (displayName) await speicher.anzeigenameNachziehen(libraryId, normalized, displayName);
  return { state };
}

/** E-Mail-Prefix als Anzeigename fuer alte Eintraege ohne `userDisplayName`. */
function emailPrefix(email: string): string {
  if (!email) return '';
  const at = email.indexOf('@');
  if (at <= 0) return email;
  return email.slice(0, at);
}

/**
 * Aggregierte Sterne-Counts und Voter-Listen pro fileId. Nur `favorite`;
 * `not_important` bleibt privat. Voter alphabetisch nach Anzeigename.
 */
export async function getAggregatedFavorites(
  libraryId: string,
  fileIds: string[],
): Promise<{ counts: Record<string, number>; voters: Record<string, FavoriteVoter[]> }> {
  if (!libraryId) throw new Error('getAggregatedFavorites: libraryId ist erforderlich');
  const counts: Record<string, number> = {};
  const voters: Record<string, FavoriteVoter[]> = {};
  if (!Array.isArray(fileIds) || fileIds.length === 0) return { counts, voters };
  const uniqueIds = Array.from(new Set(fileIds.filter(Boolean)));
  if (uniqueIds.length === 0) return { counts, voters };

  for (const d of await (await sterneSpeicher(libraryId)).sterneJeQuelle(libraryId, uniqueIds)) {
    counts[d.fileId] = (counts[d.fileId] || 0) + 1;
    if (!voters[d.fileId]) voters[d.fileId] = [];
    const persistedName = typeof d.userDisplayName === 'string' ? d.userDisplayName.trim() : '';
    voters[d.fileId].push({ email: d.userEmail, name: persistedName || emailPrefix(d.userEmail) });
  }
  for (const id of Object.keys(voters)) voters[id].sort((a, b) => a.name.localeCompare(b.name));
  return { counts, voters };
}

/**
 * fileIds einer Library mit mindestens `k` Sternen (k >= 1). Grundlage fuer
 * den serverseitigen Filter `starred=<k>` (ADR 0012).
 */
export async function fileIdsMitMindestSternen(libraryId: string, k: number): Promise<string[]> {
  if (!libraryId) throw new Error('fileIdsMitMindestSternen: libraryId ist erforderlich');
  if (!Number.isInteger(k) || k < 1) {
    throw new Error(`fileIdsMitMindestSternen: k muss eine ganze Zahl >= 1 sein, bekommen: ${String(k)}`);
  }
  return (await sterneSpeicher(libraryId)).quellenMitMindestSternen(libraryId, k);
}
