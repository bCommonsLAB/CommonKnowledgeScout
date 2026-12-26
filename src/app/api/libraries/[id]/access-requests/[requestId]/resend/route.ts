/**
 * @fileoverview Resend Invitation API Route
 * 
 * @description
 * API endpoint for resending invitation emails. Allows owners and moderators
 * to resend invitation emails for pending access requests.
 * 
 * @module api
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@/lib/auth/server';
import { getAccessRequestById } from '@/lib/repositories/library-access-repo';
import { isModeratorOrOwner } from '@/lib/repositories/library-members-repo';
import { LibraryService } from '@/lib/services/library-service';
import { mailPersonAus } from '@/lib/library-access/einladung/einwand';
import { sendeEinladung } from '@/lib/library-access/einladung/mails';
import { erneuereToken } from '@/lib/repositories/library-einladungen-repo';
import { normalizeEmail } from '@/lib/auth/user-email';

/**
 * POST /api/libraries/[id]/access-requests/[requestId]/resend
 * Versendet eine Einladungs-E-Mail erneut
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; requestId: string }> }
) {
  try {
    const { id: libraryId, requestId } = await params;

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

    // Prüfe ob Benutzer Owner oder Moderator ist
    const hasPermission = await isModeratorOrOwner(libraryId, userEmail);
    if (!hasPermission) {
      return NextResponse.json(
        { error: 'Keine Berechtigung. Nur Owner und Moderatoren können Einladungen erneut versenden.' },
        { status: 403 }
      );
    }

    // Access Request laden
    const accessRequest = await getAccessRequestById(requestId);
    if (!accessRequest) {
      return NextResponse.json(
        { error: 'Zugriffsanfrage nicht gefunden' },
        { status: 404 }
      );
    }

    // Prüfe ob es eine Einladung ist (nur Einladungen können erneut versendet werden)
    if (accessRequest.source !== 'moderatorInvite') {
      return NextResponse.json(
        { error: 'Nur Einladungen können erneut versendet werden' },
        { status: 400 }
      );
    }

    // Prüfe ob Library-ID übereinstimmt
    if (accessRequest.libraryId !== libraryId) {
      return NextResponse.json(
        { error: 'Zugriffsanfrage gehört nicht zu dieser Library' },
        { status: 400 }
      );
    }

    if (accessRequest.status !== 'pending') {
      return NextResponse.json({ error: 'Diese Einladung ist nicht mehr offen' }, { status: 409 });
    }

    // Auch nicht oeffentliche Libraries: Bis 26.12.2026 suchte diese Route nur in den
    // oeffentlichen und meldete sonst „Library nicht gefunden“.
    const library = await LibraryService.getInstance().getLibraryById(libraryId);
    if (!library) {
      return NextResponse.json(
        { error: 'Library nicht gefunden' },
        { status: 404 }
      );
    }

    const inviteToken = await erneuereToken({ art: 'gast', libraryId, id: requestId });
    if (!inviteToken) {
      return NextResponse.json({ error: 'Die Einladung ging gerade erst hinaus. Bitte in zehn Minuten noch einmal versuchen.' }, { status: 429 });
    }
    const versendet = await sendeEinladung({
      libraryId,
      libraryName: library.config?.publicPublishing?.publicName || library.label,
      einladend: mailPersonAus(user, userEmail),
      eingeladen: { email: normalizeEmail(accessRequest.userEmail), name: accessRequest.eingeladenAls ?? null },
      rolle: 'reader',
      nachricht: accessRequest.nachricht,
    }, inviteToken);
    if (!versendet) {
      return NextResponse.json({ error: 'Die E-Mail konnte nicht gesendet werden. Die Einladung besteht weiter.' }, { status: 502 });
    }

    console.log(`[API] Einladung für ${accessRequest.userEmail} erneut versendet von ${userEmail}`);

    return NextResponse.json({
      success: true,
      message: 'Einladung wurde erfolgreich erneut versendet',
    });
  } catch (error) {
    console.error('[API] Fehler beim erneuten Versenden der Einladung:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    );
  }
}

