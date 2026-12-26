/**
 * @fileoverview Library Access Requests List API Route
 * 
 * @description
 * API endpoint for listing access requests for a library. Only accessible
 * by library owners, moderators and co-creators (25.12.2026).
 * 
 * @module api
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@/lib/auth/server';
import { listAccessRequestsForLibrary } from '@/lib/repositories/library-access-repo';
import { ordnerZugriff } from '@/lib/library-access/zugriffe/ordner-zugriff';
import { normalizeEmail } from '@/lib/auth/user-email';
import { isCoCreatorOrOwner, isLibraryOwner, isModeratorOrOwner } from '@/lib/repositories/library-members-repo';

/**
 * GET /api/libraries/[id]/access-requests
 * Listet alle Zugriffsanfragen für eine Library (Owner, Moderation, Co-Creators)
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: libraryId } = await params;

    // Authentifizierung prüfen
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json(
        { error: 'Nicht authentifiziert' },
        { status: 401 }
      );
    }

    const user = await currentUser();
    if (!user?.emailAddresses?.[0]?.emailAddress) {
      return NextResponse.json(
        { error: 'Keine E-Mail-Adresse gefunden' },
        { status: 401 }
      );
    }

    const userEmail = user.emailAddresses[0].emailAddress;

    // Owner und Moderation verwalten alles; Co-Creators sehen und entscheiden Selbst-Anfragen
    const darfVerwalten = await isModeratorOrOwner(libraryId, userEmail);
    if (!darfVerwalten && !(await isCoCreatorOrOwner(libraryId, userEmail))) {
      return NextResponse.json(
        { error: 'Keine Berechtigung' },
        { status: 403 }
      );
    }

    const istOwner = await isLibraryOwner(libraryId, userEmail);

    // Optional: Filter nach Status
    const searchParams = request.nextUrl.searchParams;
    const statusParam = searchParams.get('status');
    const status = statusParam === 'pending' || statusParam === 'approved' || statusParam === 'rejected'
      ? statusParam
      : undefined;

    // Liste der Zugriffsanfragen abrufen
    const alle = await listAccessRequestsForLibrary(libraryId, status);
    // Einladungs-Token nie an den Client; Einladungen gehen Co-Creators nichts an
    const imOrdner = istOwner ? await ordnerZugriff(libraryId, alle.map((r) => normalizeEmail(r.userEmail))) : new Map<string, never>();
    const requests = (darfVerwalten ? alle : alle.filter((r) => r.source === 'self'))
      .map((r) => ({
        ...r, inviteToken: undefined, informiert: undefined, oeffnetOrdner: imOrdner.get(normalizeEmail(r.userEmail)),
        // Einwaende sehen nur der Owner und wer eingeladen hat (26.12.2026)
        einwaende: istOwner || r.invitedBy === normalizeEmail(userEmail) ? r.einwaende : undefined,
      }));

    return NextResponse.json({
      requests,
      count: requests.length,
      darfVerwalten,
    });
  } catch (error) {
    console.error('[API] Fehler beim Abrufen der Zugriffsanfragen:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    );
  }
}



