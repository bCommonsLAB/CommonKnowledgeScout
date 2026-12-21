import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@/lib/auth/server';
import { LibraryService } from '@/lib/services/library-service';
import { mergePublicPublishing, validierePublicPublishing } from '@/lib/services/public-publishing-validation';
import { libraryDateiNachSpeichern } from '@/lib/library/library-datei-nachziehen'

/**
 * PUT /api/libraries/[id]/public
 * Aktualisiert Public-Settings einer Library (Auth erforderlich)
 */
export async function PUT(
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

    // Request Body parsen
    const body = await request.json().catch(() => ({}));
    const { slugName, publicName, description, icon, apiKey, isPublic, requiresAuth, showOnHomepage, backgroundImageUrl, logoUrl, gallery, story, mitreden, siteEnabled, siteTheme, starCountsPublic, carpetEnabled, siteLinkVisible } = body;
    if (starCountsPublic !== undefined && typeof starCountsPublic !== 'boolean') {
      return NextResponse.json({ error: 'starCountsPublic muss true oder false sein' }, { status: 400 });
    }
    if (carpetEnabled !== undefined && typeof carpetEnabled !== 'boolean') {
      return NextResponse.json({ error: 'carpetEnabled muss true oder false sein' }, { status: 400 });
    }
    if (siteLinkVisible !== undefined && typeof siteLinkVisible !== 'boolean') {
      return NextResponse.json({ error: 'siteLinkVisible muss true oder false sein' }, { status: 400 });
    }

    // Validierung — dieselben Regeln wie die Bruecke (public-publishing-validation.ts).
    // S2: `siteTheme` fehlend = unveraendert, `null` = Profil loeschen.
    const verletzung = validierePublicPublishing({ slugName, publicName, description, isPublic, requiresAuth, showOnHomepage, gallery, story, mitreden, siteTheme });
    if (verletzung) {
      return NextResponse.json({ error: verletzung }, { status: 400 });
    }

    const libraryService = LibraryService.getInstance();

    // Prüfe Slug-Eindeutigkeit (wenn öffentlich und Slug geändert wurde)
    if (isPublic === true && slugName) {
      const existingLibrary = await libraryService.getPublicLibraryBySlug(slugName);
      if (existingLibrary && existingLibrary.id !== libraryId) {
        return NextResponse.json(
          { error: 'Dieser Slug-Name ist bereits vergeben' },
          { status: 409 }
        );
      }
    }

    // Public-Einstellungen nur für Owner zugänglich
    const isOwner = await libraryService.isOwner(userEmail, libraryId);
    if (!isOwner) {
      return NextResponse.json(
        { error: 'Keine Berechtigung. Nur Owner koennen Public-Einstellungen aendern.' },
        { status: 403 }
      );
    }
    const library = await libraryService.getLibrary(userEmail, libraryId);
    if (!library) {
      return NextResponse.json(
        { error: 'Library nicht gefunden' },
        { status: 404 }
      );
    }

    console.log('[API] Library vor Update:', {
      id: library.id,
      hasConfig: !!library.config,
      configKeys: library.config ? Object.keys(library.config) : [],
      hasPublicPublishing: !!library.config?.publicPublishing
    });

    const prevPub = library.config?.publicPublishing

    // Public-Publishing-Config aktualisieren
    // WICHTIG: Mergen der gesamten config-Struktur, nicht überschreiben
    // Site-Publish-Metadaten (Azure-Snapshot) nur via publish-site/depublish-site ändern — hier explizit beibehalten.
    // Merge wie in der Bruecke (public-publishing-validation.ts); Formular-Semantik:
    // fehlendes isPublic => false, fehlendes siteEnabled => false (keine Library
    // bekommt ungefragt eine Webansicht). API-Key nur aktualisieren, wenn gesetzt
    // und nicht maskiert; sonst bleibt der alte Wert.
    const gemergt = mergePublicPublishing(prevPub, {
      slugName, publicName, description, icon, requiresAuth, showOnHomepage,
      backgroundImageUrl, logoUrl, gallery, story, mitreden, siteTheme,
      isPublic: isPublic !== undefined ? isPublic : false,
      siteEnabled: siteEnabled === true,
      // ADR 0012: Formular sendet das Feld immer; fehlend => false wie siteEnabled.
      starCountsPublic: starCountsPublic === true,
      // Teppich T2: ebenso — fehlend => false, keine Library bekommt ungefragt den Teppich.
      carpetEnabled: carpetEnabled === true,
      // BR8: ebenso — fehlend => false, keine Library wird ungefragt ueber den Link sichtbar.
      siteLinkVisible: siteLinkVisible === true,
    }, library.label)
    const neuerApiKey = apiKey !== undefined && apiKey !== '' && !apiKey.includes('...') && !apiKey.includes('••••') && (apiKey.match(/\./g)?.length || 0) < 10
      ? apiKey
      : prevPub?.apiKey
    const updatedLibrary = {
      ...library,
      config: {
        ...library.config,
        publicPublishing: { ...gemergt, apiKey: neuerApiKey },
      },
    };

    console.log('[API] Library nach Update-Vorbereitung:', {
      id: updatedLibrary.id,
      hasConfig: !!updatedLibrary.config,
      configKeys: updatedLibrary.config ? Object.keys(updatedLibrary.config) : [],
      hasPublicPublishing: !!updatedLibrary.config?.publicPublishing,
      publicPublishing: updatedLibrary.config?.publicPublishing,
      requiresAuth: updatedLibrary.config?.publicPublishing?.requiresAuth,
      requiresAuthFromBody: requiresAuth,
    });

    // Library speichern
    const success = await libraryService.updateLibrary(userEmail, updatedLibrary);

    if (!success) {
      return NextResponse.json(
        { error: 'Fehler beim Aktualisieren der Library' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Public-Settings erfolgreich aktualisiert',
      libraryDatei: await libraryDateiNachSpeichern(userEmail, libraryId),
    });
  } catch (error) {
    console.error('[API] Fehler beim Aktualisieren der Public-Settings:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    );
  }
}
