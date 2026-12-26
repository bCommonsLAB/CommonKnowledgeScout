/**
 * @fileoverview Library Access Request Update API Route
 * 
 * @description
 * API endpoint for updating access request status (approve/reject).
 * Deciding: owners, moderators and co-creators; deleting: owners and moderators.
 * 
 * @module api
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@/lib/auth/server';
import { getAccessRequestById, entscheideZugriffsanfrage, entzieheZugriffsanfragen, deleteAccessRequest } from '@/lib/repositories/library-access-repo';
import { normalizeEmail } from '@/lib/auth/user-email';
import { loescheZuordnungen } from '@/lib/repositories/library-zugriffsstand-repo';
import { isCoCreatorOrOwner, isModeratorOrOwner } from '@/lib/repositories/library-members-repo';
import { invalidateAccessCheckCache } from '@/lib/library-access/access-check-cache';
import { LibraryService } from '@/lib/services/library-service';
import { invalidateLibraryContextCache } from '@/lib/chat/loader';
import { meldeEntscheidung } from '@/lib/library-access/anfrage-mails';

/**
 * PUT /api/libraries/[id]/access-requests/[requestId]
 * Aktualisiert den Status einer Zugriffsanfrage (approve/reject)
 */
export async function PUT(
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

    // Owner, Moderation und jeder Co-Creator entscheiden allein (Owner 25.12.2026)
    const darfVerwalten = await isModeratorOrOwner(libraryId, userEmail);
    if (!darfVerwalten && !(await isCoCreatorOrOwner(libraryId, userEmail))) {
      return NextResponse.json(
        { error: 'Keine Berechtigung' },
        { status: 403 }
      );
    }

    // Request Body parsen
    const body = await request.json().catch(() => ({}));
    const { status } = body;

    // Validierung
    if (status !== 'approved' && status !== 'rejected') {
      return NextResponse.json(
        { error: 'Ungültiger Status. Erlaubt: approved, rejected' },
        { status: 400 }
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

    // Prüfe ob Request zur Library gehört
    if (accessRequest.libraryId !== libraryId) {
      return NextResponse.json(
        { error: 'Zugriffsanfrage gehört nicht zu dieser Library' },
        { status: 400 }
      );
    }

    // Einladungen verwalten Owner und Moderation
    if (!darfVerwalten && accessRequest.source !== 'self') {
      return NextResponse.json({ error: 'Keine Berechtigung' }, { status: 403 });
    }

    // Nur eine offene Anfrage; haelt fest, wer entschieden hat
    if (!(await entscheideZugriffsanfrage(requestId, status, userEmail))) {
      return NextResponse.json({ error: 'Über diese Anfrage wurde schon entschieden' }, { status: 409 });
    }

    // D4-Fix: Caches des Betroffenen sofort invalidieren,
    // damit Genehmigen/Ablehnen ohne Cache-Nachlauf wirkt.
    invalidateAccessCheckCache(libraryId, accessRequest.userEmail);
    invalidateLibraryContextCache(libraryId);

    // Auch nicht oeffentliche Libraries: Name und Adresse kommen aus der Library selbst
    const library = await LibraryService.getInstance().getLibraryById(libraryId);
    if (!library) throw new Error(`Library ${libraryId} nicht gefunden — entschieden, aber keine Mail verschickt`);
    await meldeEntscheidung(library, accessRequest, status, userEmail);

    return NextResponse.json({
      success: true,
      message: `Zugriffsanfrage wurde ${status === 'approved' ? 'genehmigt' : 'abgelehnt'}`,
    });
  } catch (error) {
    console.error('[API] Fehler beim Aktualisieren der Zugriffsanfrage:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/libraries/[id]/access-requests/[requestId]
 * Löscht eine Zugriffsanfrage
 */
export async function DELETE(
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
        { error: 'Keine Berechtigung' },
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

    // Prüfe ob Request zur Library gehört
    if (accessRequest.libraryId !== libraryId) {
      return NextResponse.json(
        { error: 'Zugriffsanfrage gehört nicht zu dieser Library' },
        { status: 400 }
      );
    }

    // Genehmigt = Zugang entziehen: der Eintrag bleibt mit Zeitpunkt und Person stehen.
    // Ebenso eine offene Einladung, damit kein zweiter Eintrag oder alter Link gueltig bleibt.
    // Offene Anfrage oder abgelehnt = der Eintrag wird geloescht.
    const beenden = accessRequest.status === 'approved' || (accessRequest.status === 'pending' && accessRequest.source === 'moderatorInvite');
    const success = beenden
      ? (await entzieheZugriffsanfragen(libraryId, accessRequest.userEmail, userEmail)) > 0
      : await deleteAccessRequest(requestId);
    if (!success) {
      return NextResponse.json(
        { error: 'Fehler beim Löschen der Zugriffsanfrage' },
        { status: 500 }
      );
    }

    if (beenden) await loescheZuordnungen(libraryId, normalizeEmail(accessRequest.userEmail));

    // D4-Fix: Bei geloeschter (ggf. genehmigter) Anfrage verliert der
    // Betroffene den Zugriff sofort — nicht erst nach Cache-Ablauf.
    invalidateAccessCheckCache(libraryId, accessRequest.userEmail);
    invalidateLibraryContextCache(libraryId);

    return NextResponse.json({
      success: true,
      message: 'Zugriffsanfrage wurde erfolgreich gelöscht',
    });
  } catch (error) {
    console.error('[API] Fehler beim Löschen der Zugriffsanfrage:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    );
  }
}

