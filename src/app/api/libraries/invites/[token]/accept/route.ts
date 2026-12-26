/**
 * @fileoverview Library Invite Accept API Route
 * 
 * @description
 * API endpoint for accepting library invitations. Invited user must be
 * authenticated and their email must match the invitation. Automatically
 * approves the access request upon acceptance.
 * 
 * @module api
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@/lib/auth/server';
import { getAccessRequestByInviteToken } from '@/lib/repositories/library-access-repo';
import { getPreferredUserEmail, normalizeEmail } from '@/lib/auth/user-email';
import { beantworteEinladung, NICHT_MEHR } from '@/lib/library-access/einladung/annehmen';
import { EinladungFehler } from '@/lib/library-access/einladung/fehler';
import { LibraryService } from '@/lib/services/library-service';
import { MailjetService } from '@/lib/services/mailjet-service';

/**
 * POST /api/libraries/invites/[token]/accept
 * Nimmt eine Einladung an (nur für authentifizierte Benutzer)
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;

    // Authentifizierung prüfen
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json(
        { error: 'Bitte melden Sie sich an, um die Einladung anzunehmen' },
        { status: 401 }
      );
    }

    const user = await currentUser();
    const userEmail = getPreferredUserEmail(user);
    if (!userEmail) {
      return NextResponse.json(
        { error: 'Keine E-Mail-Adresse gefunden' },
        { status: 401 }
      );
    }

    // Access Request über Token finden
    const accessRequest = await getAccessRequestByInviteToken(token);
    if (!accessRequest) {
      return NextResponse.json(
        { error: 'Einladung nicht gefunden oder bereits verwendet' },
        { status: 404 }
      );
    }

    // Prüfe ob E-Mail übereinstimmt
    if (normalizeEmail(accessRequest.userEmail) !== userEmail) {
      return NextResponse.json(
        { 
          error: 'Diese Einladung ist für eine andere E-Mail-Adresse bestimmt',
          expectedEmail: accessRequest.userEmail,
          currentEmail: userEmail,
        },
        { status: 403 }
      );
    }

    // Prüfe ob bereits genehmigt
    if (accessRequest.status === 'approved') {
      return NextResponse.json({
        success: true,
        message: 'Einladung wurde bereits angenommen',
        libraryId: accessRequest.libraryId,
      });
    }

    // Abgelehnt, zurueckgezogen oder entzogen: Ein alter Link oeffnet nichts mehr,
    // auch nicht eine andere, inzwischen offene Einladung.
    if (accessRequest.status !== 'pending') {
      return NextResponse.json({ error: NICHT_MEHR }, { status: 409 });
    }

    await beantworteEinladung({ libraryId: accessRequest.libraryId, art: 'access-request', email: userEmail, annehmen: true });

    // Library-Informationen für E-Mail laden
    const library = await LibraryService.getInstance().getLibraryById(accessRequest.libraryId);
    const libraryName = library?.config?.publicPublishing?.publicName || library?.label || 'Library';
    const librarySlug = library?.config?.publicPublishing?.slugName || '';

    // Sende Bestätigungs-E-Mail
    await MailjetService.sendAccessApprovedEmail(
      userEmail,
      accessRequest.userName,
      libraryName,
      librarySlug
    );

    return NextResponse.json({
      success: true,
      message: 'Einladung wurde erfolgreich angenommen',
      libraryId: accessRequest.libraryId,
      librarySlug,
    });
  } catch (error) {
    if (error instanceof EinladungFehler) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('[API] Fehler beim Akzeptieren der Einladung:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    );
  }
}

