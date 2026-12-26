/**
 * @fileoverview Library Access Request API Route
 * 
 * @description
 * API endpoint for creating self-service access requests. Users can request
 * access to libraries that require authentication. Sends confirmation email
 * to user and notification emails to owner, moderators and co-creators.
 * 
 * @module api
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@/lib/auth/server';
import { ladeAnfrageZiel } from '@/lib/library-access/anfrage-ziel';
import { getRequestHost } from '@ks/shell';
import { stelleZugriffsanfrage } from '@/lib/repositories/library-access-repo';
import { canReadLibrary } from '@/lib/repositories/library-members-repo';
import { invalidateAccessCheckCache } from '@/lib/library-access/access-check-cache';
import { meldeNeueAnfrage } from '@/lib/library-access/anfrage-mails';

/**
 * POST /api/libraries/[id]/access-request
 * Erstellt eine neue Zugriffsanfrage für einen angemeldeten Benutzer
 */
export async function POST(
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
    const userName = `${user.firstName || ''} ${user.lastName || ''}`.trim() || userEmail;

    // Library laden: oeffentlich mit Anmeldepflicht, oder Wir-Raum mit Website
    // ueber den Link (BR8, Owner-Entscheid 22.12.2026). Sonst kein Ziel — auch
    // nicht verraten, dass es die Library gibt.
    const ziel = await ladeAnfrageZiel(libraryId, getRequestHost(request));
    if (!ziel) {
      return NextResponse.json(
        { error: 'Library nicht gefunden' },
        { status: 404 }
      );
    }
    const library = ziel.library;

    if (!ziel.anfrageMoeglich) {
      return NextResponse.json(
        { error: 'Diese Library erfordert keine Zugriffsanfrage' },
        { status: 400 }
      );
    }

    // Wer schon Lesezugang hat (Mitglied jeder Rolle), braucht keine Anfrage
    if (await canReadLibrary(libraryId, userEmail)) {
      return NextResponse.json(
        { error: 'Sie haben bereits Zugriff auf diese Library' },
        { status: 400 }
      );
    }

    // Hoechstens einmal, auch bei gleichzeitigen Klicks: Nur eine neue Anfrage loest Mails aus.
    const ergebnis = await stelleZugriffsanfrage({ libraryId, userEmail, userName });
    switch (ergebnis.art) {
      case 'approved':
        return NextResponse.json({ error: 'Sie haben bereits Zugriff auf diese Library' }, { status: 400 });
      case 'pending':
        return NextResponse.json({ error: 'Ihre Anfrage wird bereits bearbeitet' }, { status: 400 });
      case 'zu_frueh':
        return NextResponse.json(
          { error: 'Ihre letzte Anfrage wurde abgelehnt. Eine neue Anfrage ist einen Tag danach möglich.' },
          { status: 429 }
        );
      case 'neu':
        break;
      default: {
        const unbekannt: never = ergebnis;
        throw new Error(`Unbekanntes Ergebnis einer Anfrage: ${JSON.stringify(unbekannt)}`);
      }
    }
    const { requestId } = ergebnis;
    invalidateAccessCheckCache(libraryId, userEmail);

    // Bestaetigung an die Person, Nachricht an Owner, Moderation und Co-Creators
    await meldeNeueAnfrage(library, { email: userEmail, name: userName });

    return NextResponse.json({
      success: true,
      requestId,
      message: 'Zugriffsanfrage wurde erfolgreich erstellt',
    });
  } catch (error) {
    console.error('[API] Fehler beim Erstellen der Zugriffsanfrage:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    );
  }
}

