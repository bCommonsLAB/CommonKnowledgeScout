import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@/lib/auth/server';
import { LibraryService } from '@/lib/services/library-service';
import { mergePublicPublishing, validierePublicPublishing } from '@/lib/services/public-publishing-validation';
import { erzeugePasswortHash, passwortVerletzung } from '@/lib/besucher-passwort/passwort-hash'
import { invalidateLibraryContextCache } from '@/lib/chat/loader'
import { libraryDateiNachSpeichern } from '@/lib/library/library-datei-nachziehen'
import { begleitungsSperre, ladePatchZiel, ownerFelderBehalten } from '@/lib/library-access/einrichten-patch'

/**
 * PUT /api/libraries/[id]/public
 * Aktualisiert Public-Settings einer Library (Auth erforderlich).
 *
 * Owner und Prozessbegleitung (BR6, Owner-Entscheid 21.12.2026). Die
 * Prozessbegleitung darf nur die einrichten-Felder von `publicPublishing`
 * aendern (Feldtrennung wie bei PATCH, `einrichten-felder.ts`); aendert der
 * Aufruf ein Owner-Feld (z. B. isPublic, slugName), gibt es 403 und nichts
 * wird gespeichert.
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
    const { slugName, publicName, description, icon, apiKey, isPublic, requiresAuth, showOnHomepage, backgroundImageUrl, logoUrl, gallery, story, mitreden, siteEnabled, siteTheme, starCountsPublic, carpetEnabled, siteLinkVisible, passwordProtected, password } = body;
    if (starCountsPublic !== undefined && typeof starCountsPublic !== 'boolean') {
      return NextResponse.json({ error: 'starCountsPublic muss true oder false sein' }, { status: 400 });
    }
    if (carpetEnabled !== undefined && typeof carpetEnabled !== 'boolean') {
      return NextResponse.json({ error: 'carpetEnabled muss true oder false sein' }, { status: 400 });
    }
    if (siteLinkVisible !== undefined && typeof siteLinkVisible !== 'boolean') {
      return NextResponse.json({ error: 'siteLinkVisible muss true oder false sein' }, { status: 400 });
    }

    if (passwordProtected !== undefined && typeof passwordProtected !== 'boolean') {
      return NextResponse.json({ error: 'passwordProtected muss true oder false sein' }, { status: 400 });
    }
    if (password !== undefined) {
      const fehler = passwordProtected === true ? passwortVerletzung(password) : 'Ein Passwort lässt sich nur mit eingeschaltetem Passwortschutz setzen';
      if (fehler) return NextResponse.json({ error: fehler }, { status: 400 });
    }

    // Validierung — dieselben Regeln wie die Bruecke (public-publishing-validation.ts).
    // S2: `siteTheme` fehlend = unveraendert, `null` = Profil loeschen.
    const verletzung = validierePublicPublishing({ slugName, publicName, description, isPublic, requiresAuth, showOnHomepage, passwordProtected, gallery, story, mitreden, siteTheme });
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

    // Owner oder Prozessbegleitung; die Begleitung schreibt ins Dokument des Owners.
    const ziel = await ladePatchZiel(userEmail, libraryId);
    if ('antwort' in ziel) return ziel.antwort;
    const library = ziel.library;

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
      slugName, publicName, description, icon, requiresAuth, showOnHomepage, passwordProtected,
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
    // Prozessbegleitung (BR6): nicht gesendete Owner-Felder bleiben, wie sie sind
    // (statt der Formular-Voreinstellung „fehlend => false“); gesendete prueft begleitungsSperre.
    const publicPublishing = ziel.istOwner ? gemergt : ownerFelderBehalten(prevPub, gemergt, Object.keys(body))
    const passwordHash = password !== undefined ? await erzeugePasswortHash(password) : publicPublishing.passwordHash
    // Der wirksame Stand zaehlt: Ein aelteres Formular ohne das Feld darf den Schutz nicht aushebeln.
    if (publicPublishing.passwordProtected === true) {
      const konflikt = validierePublicPublishing(publicPublishing)
      if (konflikt) return NextResponse.json({ error: konflikt }, { status: 400 })
      if (!passwordHash) return NextResponse.json({ error: 'Bitte ein Passwort eingeben, um den Passwortschutz einzuschalten' }, { status: 400 })
    }
    const updatedLibrary = {
      ...library,
      config: {
        ...library.config,
        publicPublishing: { ...publicPublishing, apiKey: neuerApiKey, passwordHash },
      },
    };

    console.log('[API] Library nach Update-Vorbereitung:', {
      id: updatedLibrary.id,
      hasConfig: !!updatedLibrary.config,
      configKeys: updatedLibrary.config ? Object.keys(updatedLibrary.config) : [],
      hasPublicPublishing: !!updatedLibrary.config?.publicPublishing,
      requiresAuth: updatedLibrary.config?.publicPublishing?.requiresAuth,
      requiresAuthFromBody: requiresAuth,
    });

    // Prozessbegleitung: Owner-Felder (Sichtbarkeit, Adresse, Schluessel …) nie still verwerfen — 403.
    const sperre = begleitungsSperre(ziel, updatedLibrary);
    if (sperre) return sperre;

    // Library speichern
    const success = await libraryService.updateLibrary(ziel.speicherEmail, updatedLibrary);

    if (!success) {
      return NextResponse.json(
        { error: 'Fehler beim Aktualisieren der Library' },
        { status: 500 }
      );
    }

    // Ein neuer Schutz gilt sofort, nicht erst nach Ablauf des Kontext-Caches.
    invalidateLibraryContextCache(libraryId);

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
