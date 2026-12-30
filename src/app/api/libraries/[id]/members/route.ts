/**
 * @fileoverview Library Members API Route
 * 
 * @description
 * API endpoint for managing library members (moderators, co-creators).
 * Eingeladen wird ueber `/api/libraries/[id]/invites` (Owner, Co-Creators,
 * Moderation; 26.12.2026). Hier: Liste, erneut senden, entfernen (Owner).
 * 
 * @module api
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@/lib/auth/server';
import { getMember, listMembers } from '@/lib/repositories/library-members-repo';
import { LibraryService } from '@/lib/services/library-service';
import { mailPersonAus } from '@/lib/library-access/einladung/einwand';
import { sendeEinladung } from '@/lib/library-access/einladung/mails';
import { erneuereToken } from '@/lib/repositories/library-einladung-token';
import { alsOffeneEinladung } from '@/lib/repositories/library-rollenwechsel';
import { getPreferredUserEmail, normalizeEmail } from '@/lib/auth/user-email';
import { darfEinrichten } from '@/lib/repositories/library-prozessbegleitung';
import { entzieheZugang } from '@/lib/library-access/zugang-entziehen';
import { ordnerZugriff } from '@/lib/library-access/zugriffe/ordner-zugriff';
import { mitgliederFuerBegleitung } from '@/lib/library-access/mitglieder-fuer-begleitung';

/**
 * GET /api/libraries/[id]/members
 * Listet alle Mitglieder einer Library (pending + active).
 *
 * Owner: `verwaltung: 'voll'`. Prozessbegleitung (BR6, Owner-Entscheid
 * 21.12.2026): liest die Liste, um den Zusatz „begleitet das Gespräch“ zu
 * setzen — `verwaltung: 'nur-prozessbegleitung'`, dann OHNE E-Mail-Adressen:
 * Anzeigename und undurchsichtige Kennung je Mitglied (Owner-Entscheid
 * 21.12.2026). Rollen aendern und entfernen bleiben beim Owner
 * (PUT/DELETE pruefen weiter Besitz).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: libraryId } = await params;

    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json(
        { error: 'Nicht authentifiziert' },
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

    // Owner verwaltet alles; die Prozessbegleitung sieht die Liste nur fuer ihren Schalter.
    const libraryService = LibraryService.getInstance();
    const ownerCheck = await libraryService.isOwner(userEmail, libraryId);
    if (!ownerCheck && !(await darfEinrichten(libraryId, userEmail))) {
      return NextResponse.json(
        { error: 'Keine Berechtigung. Mitglieder sehen der Owner und die Prozessbegleitung.' },
        { status: 403 }
      );
    }

    const members = await listMembers(libraryId);

    // Einladungs-Token sind Zugangsgeheimnisse und gehen nie an den Client.
    const imOrdner = ownerCheck ? await ordnerZugriff(libraryId, members.map((m) => normalizeEmail(m.userEmail))) : new Map<string, never>();
    if (ownerCheck) return NextResponse.json({ members: members.map((m) => ({ ...m, oeffnetOrdner: imOrdner.get(normalizeEmail(m.userEmail)), inviteToken: undefined, ...(m.rollenwechsel ? { rollenwechsel: { ...m.rollenwechsel, inviteToken: undefined } } : {}) })), verwaltung: 'voll' });
    return NextResponse.json({ members: await mitgliederFuerBegleitung(members), verwaltung: 'nur-prozessbegleitung' });
  } catch (error) {
    console.error('[API] Fehler beim Laden der Mitglieder:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/libraries/[id]/members
 * Sendet die Einladungs-E-Mail erneut (nur fuer pending Members).
 * 
 * Body: { email: string }
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: libraryId } = await params;

    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json(
        { error: 'Nicht authentifiziert' },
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

    // Nur Owner koennen erneut senden
    const libraryService = LibraryService.getInstance();
    const isOwner = await libraryService.isOwner(userEmail, libraryId);
    if (!isOwner) {
      return NextResponse.json(
        { error: 'Keine Berechtigung.' },
        { status: 403 }
      );
    }
    const library = await libraryService.getLibrary(userEmail, libraryId);

    const body = await request.json().catch(() => ({}));
    const { email: memberEmail } = body;

    if (!memberEmail || typeof memberEmail !== 'string') {
      return NextResponse.json(
        { error: 'E-Mail-Adresse ist erforderlich' },
        { status: 400 }
      );
    }

    const mitglied = await getMember(libraryId, memberEmail);
    const angebot = mitglied && alsOffeneEinladung(mitglied);
    const member = angebot ?? mitglied;
    if (!member || member.status !== 'pending' || member.role === 'owner') {
      return NextResponse.json(
        { error: 'Keine ausstehende Einladung fuer diese E-Mail-Adresse gefunden.' },
        { status: 404 }
      );
    }
    if (!library) throw new Error(`Library ${libraryId} nicht gefunden`);
    const newToken = await erneuereToken({ art: angebot ? 'wechsel' : 'mitglied', libraryId, userEmail: member.userEmail });
    if (!newToken) {
      return NextResponse.json({ error: 'Die Einladung ging gerade erst hinaus. Bitte in zehn Minuten noch einmal versuchen.' }, { status: 429 });
    }

    const emailSent = await sendeEinladung({
      libraryId,
      libraryName: library.config?.publicPublishing?.publicName || library.label,
      einladend: mailPersonAus(user, userEmail),
      eingeladen: { email: normalizeEmail(member.userEmail), name: member.eingeladenAls ?? null },
      rolle: member.role,
      feldpflege: member.feldpflege,
      nachricht: member.nachricht,
    }, newToken);

    return NextResponse.json({
      success: true,
      message: emailSent
        ? `Einladung wurde erneut an ${memberEmail} gesendet.`
        : `Neuer Token wurde erstellt, E-Mail konnte jedoch nicht gesendet werden.`,
      emailSent,
    });
  } catch (error) {
    console.error('[API] Fehler beim erneuten Senden der Einladung:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/libraries/[id]/members
 * Entfernt ein Mitglied aus einer Library
 * 
 * Query: ?email=user@example.com
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: libraryId } = await params;

    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json(
        { error: 'Nicht authentifiziert' },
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

    // Nur Owner koennen Mitglieder entfernen
    const libraryService = LibraryService.getInstance();
    const isOwner = await libraryService.isOwner(userEmail, libraryId);
    if (!isOwner) {
      return NextResponse.json(
        { error: 'Keine Berechtigung. Nur Owner koennen Mitglieder entfernen.' },
        { status: 403 }
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const memberEmail = searchParams.get('email');

    if (!memberEmail) {
      return NextResponse.json(
        { error: 'E-Mail-Adresse ist erforderlich' },
        { status: 400 }
      );
    }

    await entzieheZugang(libraryId, memberEmail, userEmail);

    return NextResponse.json({
      success: true,
      message: 'Mitglied wurde erfolgreich entfernt',
    });
  } catch (error) {
    console.error('[API] Fehler beim Entfernen des Mitglieds:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    );
  }
}
