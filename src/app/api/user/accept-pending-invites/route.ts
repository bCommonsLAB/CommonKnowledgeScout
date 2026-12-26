/**
 * @fileoverview Pending Invites API Route
 *
 * @description
 * GET  – Liefert alle ausstehenden Einladungen (Member + Access-Requests) für den aktuellen Benutzer.
 * POST – Akzeptiert oder lehnt eine einzelne Einladung ab.
 *        Body: { libraryId: string, type: 'member' | 'access-request', action: 'accept' | 'decline' }
 *
 * Wird vom useAutoAcceptInvites-Hook beim App-Start aufgerufen,
 * um dem Benutzer einen Dialog zur Annahme/Ablehnung anzuzeigen.
 *
 * @module api
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@/lib/auth/server';
import { getPendingInvitesByEmail } from '@/lib/repositories/library-access-repo';
import { getPreferredUserEmail, normalizeEmail } from '@/lib/auth/user-email';
import { beantworteEinladung } from '@/lib/library-access/einladung/annehmen';
import { EinladungFehler } from '@/lib/library-access/einladung/fehler';
import { clerkNamen } from '@/lib/library-access/mitglieder-fuer-begleitung';
import { getPendingMembersByEmail } from '@/lib/repositories/library-members-repo';
import { alsOffeneEinladung, angeboteAn } from '@/lib/repositories/library-rollenwechsel';
import { LibraryService } from '@/lib/services/library-service';

/** Einheitliches Format für ausstehende Einladungen (Client-seitig) */
export interface PendingInvite {
  libraryId: string;
  libraryLabel: string;
  role: string;
  /** Name der einladenden Person, nie ihre Adresse; `null` ohne Namen im Konto. */
  invitedBy: string | null;
  /** „Warum lade ich ein?“ */
  nachricht: string | null;
  invitedAt: string;
  /** 'member' = Co-Creator/Moderator, 'access-request' = Reader */
  type: 'member' | 'access-request';
}

/**
 * GET /api/user/accept-pending-invites
 * Liefert alle ausstehenden Einladungen ohne sie zu verändern.
 */
export async function GET() {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 });
    }

    const user = await currentUser();
    const userEmail = getPreferredUserEmail(user);
    if (!userEmail) {
      return NextResponse.json({ error: 'Keine E-Mail-Adresse gefunden' }, { status: 401 });
    }

    const libraryService = LibraryService.getInstance();
    const invites: PendingInvite[] = [];

    // Member-Einladungen (Co-Creator / Moderator)
    const angebote = (await angeboteAn(userEmail)).flatMap((m) => alsOffeneEinladung(m) ?? []);
    const pendingMembers = [...(await getPendingMembersByEmail(userEmail)), ...angebote];
    // Aeltere Mehrfach-Einladungen derselben Library: eine Zeile genuegt, beantwortet werden alle.
    const pendingAccess = (await getPendingInvitesByEmail(userEmail))
      .filter((a, i, alle) => alle.findIndex((b) => b.libraryId === a.libraryId) === i);
    const namen = await clerkNamen([...new Set([...pendingMembers.map((m) => m.addedBy), ...pendingAccess.map((a) => a.invitedBy)]
      .filter((e): e is string => Boolean(e)).map(normalizeEmail))]);
    for (const m of pendingMembers) {
      const lib = await libraryService.getLibraryById(m.libraryId);
      invites.push({
        libraryId: m.libraryId,
        libraryLabel: lib?.label || m.libraryId,
        role: m.role,
        invitedBy: namen.get(normalizeEmail(m.addedBy)) ?? null,
        nachricht: m.nachricht ?? null,
        invitedAt: m.addedAt ? new Date(m.addedAt).toISOString() : new Date().toISOString(),
        type: 'member',
      });
    }

    // Access-Request-Einladungen (Reader)
    for (const a of pendingAccess) {
      const lib = await libraryService.getLibraryById(a.libraryId);
      invites.push({
        libraryId: a.libraryId,
        libraryLabel: lib?.label || a.libraryId,
        role: 'reader',
        invitedBy: a.invitedBy ? namen.get(normalizeEmail(a.invitedBy)) ?? null : null,
        nachricht: a.nachricht ?? null,
        invitedAt: a.requestedAt ? new Date(a.requestedAt).toISOString() : new Date().toISOString(),
        type: 'access-request',
      });
    }

    return NextResponse.json({ invites });
  } catch (error) {
    console.error('[API] Fehler beim Laden ausstehender Einladungen:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/user/accept-pending-invites
 * Akzeptiert oder lehnt eine einzelne Einladung ab.
 * Body: { libraryId, type, action }
 */
export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 });
    }

    const user = await currentUser();
    const userEmail = getPreferredUserEmail(user);
    if (!userEmail) {
      return NextResponse.json({ error: 'Keine E-Mail-Adresse gefunden' }, { status: 401 });
    }


    const body = await request.json().catch(() => ({}));
    const { libraryId, type, action } = body as {
      libraryId?: string;
      type?: 'member' | 'access-request';
      action?: 'accept' | 'decline';
    };

    if (!libraryId || (type !== 'member' && type !== 'access-request') || (action !== 'accept' && action !== 'decline')) {
      return NextResponse.json(
        { error: 'libraryId, type und action sind erforderlich' },
        { status: 400 }
      );
    }

    await beantworteEinladung({ libraryId, art: type, email: userEmail, annehmen: action === 'accept' });

    const label = action === 'accept' ? 'akzeptiert' : 'abgelehnt';
    console.log(`[API] Einladung ${label}: ${userEmail} → ${libraryId} (${type})`);

    // Bei Accept: Library-Infos zurückgeben für Navigation
    if (action === 'accept') {
      const libraryService = LibraryService.getInstance();
      const lib = await libraryService.getLibraryById(libraryId);
      return NextResponse.json({
        success: true,
        action,
        library: lib ? {
          id: lib.id,
          slug: lib.config?.publicPublishing?.slugName || null,
          label: lib.label,
        } : null,
      });
    }

    return NextResponse.json({ success: true, action });
  } catch (error) {
    if (error instanceof EinladungFehler) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('[API] Fehler beim Verarbeiten der Einladung:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    );
  }
}
