/**
 * @fileoverview Library Access Request Repository
 * 
 * @description
 * MongoDB repository for managing library access requests. Handles CRUD operations
 * for access requests including self-service requests and moderator invitations.
 * 
 * @module repositories
 * 
 * @exports
 * - Einladungen (Gaeste) anlegen und zuruecknehmen: siehe `library-einladungen-repo.ts` (26.12.2026)
 * - getAccessRequestByUserAndLibrary: Gets access request for user and library
 * - getAccessRequestById: Gets access request by ID
 * - listAccessRequestsForLibrary: Lists all access requests for a library
 * - stelleZugriffsanfrage / entscheideZugriffsanfrage: einmal stellen, einmal entscheiden (25.12.2026)
 * - beantworteGastEinladung: eingeladene Person nimmt an oder lehnt ab
 * - getAccessRequestByInviteToken: Gets access request by invite token
 * - hasUserAccess: Checks if user has access to library
 * 
 * @dependencies
 * - @/lib/mongodb-service: MongoDB connection and collection access
 * - @/types/library-access: Access request type definitions
 * - mongodb: MongoDB driver types
 * - crypto: UUID generation
 */

import 'server-only'
import { getCollection } from '@/lib/mongodb-service';
import { verlangeMongoDb } from '@/lib/db/umsetzung';
import { buildCaseInsensitiveEmailRegex, normalizeEmail } from '@/lib/auth/user-email';
import crypto from 'crypto';
import type { Collection } from 'mongodb';
import type { LibraryAccessRequest, AccessRequestStatus } from '@/types/library-access';

const COLLECTION_NAME = 'library_access_requests';

/**
 * Gibt die MongoDB-Collection für Access Requests zurück und erstellt Indizes
 */
export async function getAccessRequestsCollection(): Promise<Collection<LibraryAccessRequest>> {
  // Domaene „nein“ fuer SQL (Plan library-lebenszyklus §11.2): unter postgres ein Fehler.
  verlangeMongoDb(COLLECTION_NAME);
  const col = await getCollection<LibraryAccessRequest>(COLLECTION_NAME);
  try {
    await Promise.all([
      col.createIndex({ id: 1 }, { unique: true, name: 'id_unique' }),
      col.createIndex({ libraryId: 1, userEmail: 1 }, { name: 'library_user' }),
      col.createIndex({ inviteToken: 1 }, { unique: true, sparse: true, name: 'inviteToken_unique' }),
      col.createIndex({ libraryId: 1, status: 1, requestedAt: -1 }, { name: 'library_status_requestedAt_desc' }),
    ]);
  } catch {
    // Indizes existieren bereits oder Fehler beim Erstellen (ignorieren)
  }
  return col;
}

/**
 * Ruft Zugriffsanfrage für Benutzer und Library ab
 * 
 * @param libraryId Library-ID
 * @param userEmail Benutzer-E-Mail
 * @returns Access Request oder null wenn nicht gefunden
 */
export async function getAccessRequestByUserAndLibrary(
  libraryId: string,
  userEmail: string
): Promise<LibraryAccessRequest | null> {
  const alle = await anfragenVon(libraryId, userEmail);
  return alle.find((a) => a.status === 'approved') ?? alle.find((a) => a.status === 'pending') ?? alle[0] ?? null;
}

/** Alle Anfragen einer Person an eine Library, neueste zuerst. */
async function anfragenVon(libraryId: string, userEmail: string): Promise<LibraryAccessRequest[]> {
  const col = await getAccessRequestsCollection();
  return await col.find({ libraryId, userEmail }).sort({ requestedAt: -1 }).toArray();
}

/** Nach einer Ablehnung darf fruehestens nach dieser Zeit neu angefragt werden (keine Mailflut). */
export const NEU_ANFRAGEN_NACH_MS = 24 * 60 * 60_000;

export type AnfrageErgebnis =
  | { art: 'neu'; requestId: string }
  | { art: 'approved' | 'pending' | 'zu_frueh' };

/**
 * Stellt eine Anfrage hoechstens einmal: Die Kennung folgt aus Library, Person
 * und voriger Anfrage, der eindeutige Index auf `id` laesst von gleichzeitigen
 * Versuchen genau einen durch. Nur `neu` darf Mails ausloesen.
 */
export async function stelleZugriffsanfrage(
  wer: { libraryId: string; userEmail: string; userName: string }, jetzt: Date = new Date(),
): Promise<AnfrageErgebnis> {
  const alle = await anfragenVon(wer.libraryId, wer.userEmail);
  if (alle.some((a) => a.status === 'approved')) return { art: 'approved' };
  if (alle.some((a) => a.status === 'pending')) return { art: 'pending' };
  const vorige = alle[0];
  // Entzogen ist keine Ablehnung: Die Person darf sofort neu anfragen.
  if (vorige?.reviewedAt && !vorige.withdrawn && jetzt.getTime() - new Date(vorige.reviewedAt).getTime() < NEU_ANFRAGEN_NACH_MS) return { art: 'zu_frueh' };
  const requestId = crypto.createHash('sha256').update(JSON.stringify([wer.libraryId, wer.userEmail, vorige?.id ?? null])).digest('hex');
  try {
    await (await getAccessRequestsCollection()).insertOne({ ...wer, id: requestId, status: 'pending', source: 'self', requestedAt: jetzt });
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === 11000) return { art: 'pending' };
    throw error;
  }
  return { art: 'neu', requestId };
}

/**
 * Entscheidet eine OFFENE Anfrage und haelt fest, wer das war. `false`: schon
 * entschieden — wer zuerst kommt, gilt; die zweite Person loest keine Mail aus.
 */
export async function entscheideZugriffsanfrage(
  id: string, status: 'approved' | 'rejected', reviewedBy: string,
): Promise<boolean> {
  const col = await getAccessRequestsCollection();
  const result = await col.updateOne({ id, status: 'pending' }, { $set: { status, reviewedAt: new Date(), reviewedBy } });
  return result.modifiedCount === 1;
}

/**
 * Ruft Zugriffsanfrage nach ID ab
 * 
 * @param id Request-ID
 * @returns Access Request oder null wenn nicht gefunden
 */
export async function getAccessRequestById(id: string): Promise<LibraryAccessRequest | null> {
  const col = await getAccessRequestsCollection();
  return await col.findOne({ id });
}

/**
 * Listet alle Zugriffsanfragen für eine Library
 * 
 * @param libraryId Library-ID
 * @param status Optional: Filter nach Status
 * @returns Array von Access Requests, sortiert nach requestedAt DESC
 */
export async function listAccessRequestsForLibrary(
  libraryId: string,
  status?: AccessRequestStatus
): Promise<LibraryAccessRequest[]> {
  const col = await getAccessRequestsCollection();
  const filter: Record<string, unknown> = { libraryId };
  if (status) {
    filter.status = status;
  }
  
  return await col.find(filter).sort({ requestedAt: -1 }).toArray();
}

/**
 * Beantwortet eine OFFENE Einladung. Die Adresse wird dabei normalisiert:
 * Aeltere Einladungen tragen sie in der eingetippten Schreibweise, und dann
 * faende die Zugangspruefung die zugesagte Person nicht.
 */
export async function beantworteGastEinladung(
  einladung: LibraryAccessRequest, status: 'approved' | 'rejected',
): Promise<boolean> {
  const col = await getAccessRequestsCollection();
  const result = await col.updateOne(
    { id: einladung.id, status: 'pending' },
    {
      $set: { status, reviewedAt: new Date(), reviewedBy: einladung.invitedBy || 'system', userEmail: normalizeEmail(einladung.userEmail) },
      // Abgelehnt: Der Link gilt nicht mehr.
      ...(status === 'rejected' ? { $unset: { inviteToken: '' as const } } : {}),
    }
  );
  return result.modifiedCount === 1;
}

/**
 * Ruft Zugriffsanfrage nach Invite-Token ab
 * 
 * @param token Invite-Token
 * @returns Access Request oder null wenn nicht gefunden
 */
export async function getAccessRequestByInviteToken(
  token: string
): Promise<LibraryAccessRequest | null> {
  const col = await getAccessRequestsCollection();
  // Abgelehnt oder entzogen: Der alte Link oeffnet nichts mehr.
  return await col.findOne({ inviteToken: token, status: { $ne: 'rejected' } });
}

/**
 * Prüft ob Benutzer Zugriff auf Library hat
 * 
 * @param libraryId Library-ID
 * @param userEmail Benutzer-E-Mail
 * @returns true wenn Benutzer approved Access Request hat
 */
export async function hasUserAccess(
  libraryId: string,
  userEmail: string
): Promise<boolean> {
  const col = await getAccessRequestsCollection();
  const request = await col.findOne({
    libraryId,
    userEmail,
    status: 'approved',
  });
  
  return request !== null;
}

/**
 * Ruft alle ausstehenden Einladungen für eine E-Mail-Adresse ab
 * 
 * @param userEmail Benutzer-E-Mail
 * @returns Array von ausstehenden Access Requests mit inviteToken
 */
export async function getPendingInvitesByEmail(
  userEmail: string
): Promise<LibraryAccessRequest[]> {
  const col = await getAccessRequestsCollection();
  return await col.find({
    userEmail: { $regex: buildCaseInsensitiveEmailRegex(userEmail) },
    status: 'pending',
    inviteToken: { $exists: true, $ne: null as unknown as string },
  }).toArray();
}

/**
 * Ruft alle genehmigten Zugriffsanfragen für eine E-Mail-Adresse ab.
 * Wird verwendet, um geteilte Libraries im Dropdown anzuzeigen.
 * 
 * @param userEmail Benutzer-E-Mail
 * @returns Array von genehmigten Access Requests
 */
export async function getApprovedAccessRequestsByEmail(
  userEmail: string
): Promise<LibraryAccessRequest[]> {
  const col = await getAccessRequestsCollection();
  return await col.find({
    userEmail,
    status: 'approved',
  }).toArray();
}

/**
 * Beendet jeden Zugang, den eine Person ueber Anfragen oder Gast-Einladungen
 * hat (genehmigt oder offen, jede Schreibweise der Adresse). Die Eintraege
 * bleiben mit Zeitpunkt und handelnder Person stehen; alte Einladungslinks
 * gelten nicht mehr. Antwort: Zahl der beendeten Eintraege.
 *
 * `nurOffeneVon`: nur noch offene Einladungen dieser Person. Wer eingeladen hat,
 * darf die eigene Einladung zurueckziehen, aber niemandem den Zugang nehmen.
 */
export async function entzieheZugriffsanfragen(libraryId: string, userEmail: string, entzogenVon: string, nurOffeneVon?: string): Promise<number> {
  const col = await getAccessRequestsCollection();
  const result = await col.updateMany(
    { libraryId, userEmail: { $regex: buildCaseInsensitiveEmailRegex(normalizeEmail(userEmail)) }, ...(nurOffeneVon === undefined
        ? { status: { $in: ['approved', 'pending'] } }
        : { status: 'pending', source: 'moderatorInvite', invitedBy: { $regex: buildCaseInsensitiveEmailRegex(normalizeEmail(nurOffeneVon)) } }) },
    { $set: { status: 'rejected', withdrawn: true, reviewedAt: new Date(), reviewedBy: entzogenVon }, $unset: { inviteToken: '' } },
  );
  return result.modifiedCount;
}

/**
 * Löscht eine Zugriffsanfrage
 * 
 * @param id Request-ID
 * @returns true wenn erfolgreich gelöscht
 */
export async function deleteAccessRequest(id: string): Promise<boolean> {
  const col = await getAccessRequestsCollection();
  const result = await col.deleteOne({ id });
  return result.deletedCount === 1;
}

