import { NextRequest, NextResponse } from 'next/server';
import { localizePublicTexts, requestLocale } from '@/lib/public-texts/localize-library-texts'
import { LibraryService } from '@/lib/services/library-service';
import { websiteUeberLinkSichtbar } from '@/lib/website/link-sicht';
import { linkSichtLibrary } from '@/lib/website/link-sicht-library';
import { pruefeLinkSichtHost } from '@/lib/website/link-sicht-host';
import { besucherDarfLesen } from '@/lib/besucher-passwort/besucher-zugang';
import { getRequestHost } from '@ks/shell';

/**
 * Next.js Route Segment Config für Caching
 * Cache die Antwort für 60 Sekunden (revalidate)
 * Dies reduziert die Datenbanklast erheblich für öffentliche Libraries
 */
export const revalidate = 60; // Cache für 60 Sekunden

/**
 * GET /api/public/libraries/[slug]
 * Liefert Library-Details nach Slug (ohne Authentifizierung)
 * 
 * PERFORMANCE: Diese Route wird gecacht (60 Sekunden), um häufige Requests zu vermeiden
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;

    if (!slug) {
      return NextResponse.json(
        { error: 'Slug-Name fehlt' },
        { status: 400 }
      );
    }

    const libraryService = LibraryService.getInstance();
    const library = await libraryService.getPublicLibraryBySlug(slug);

    if (!library) {
      // BR8: Wir-Raum mit Website ueber den Link — nur die Angaben fuer die Seiten.
      const linkLibrary = await libraryService.getLibraryByPublishingSlug(slug);
      // Nur auf der Hauptplattform, nicht unter einer gemappten Domain (Owner 22.12.2026).
      if (
        linkLibrary &&
        websiteUeberLinkSichtbar(linkLibrary.config?.publicPublishing) &&
        pruefeLinkSichtHost(getRequestHost(request), 'public/libraries', linkLibrary.id)
      ) {
        return NextResponse.json({ library: linkSichtLibrary(linkLibrary, slug, requestLocale(request)) });
      }
      return NextResponse.json(
        { error: 'Library nicht gefunden' },
        { status: 404 }
      );
    }

    // Prüfe ob Library wirklich öffentlich ist
    if (library.config?.publicPublishing?.isPublic !== true) {
      return NextResponse.json(
        { error: 'Library nicht öffentlich verfügbar' },
        { status: 403 }
      );
    }

    const pub = library.config?.publicPublishing
    // ADR 0014: Besucher-Texte in der Fassung der Oberflaechensprache
    const texte = localizePublicTexts(pub, requestLocale(request))

    // Besucher-Passwort: ohne Zugang nur, was die Eingabeseite braucht (Name, Farben, Logo).
    // Teilnehmende laden danach ueber `explore-by-slug` und sehen die Eingabe nicht.
    if (!(await besucherDarfLesen(library))) {
      return NextResponse.json({
        library: {
          id: library.id, label: texte?.publicName || library.label, slugName: pub?.slugName,
          logoUrl: pub?.logoUrl, siteTheme: pub?.siteTheme, passwordRequired: true,
        },
      });
    }

    // Nur sichere Daten zurückgeben.
    const safeLibrary = {
      id: library.id,
      label: texte?.publicName || library.label,
      slugName: pub?.slugName,
      description: texte?.description,
      icon: pub?.icon,
      requiresAuth: pub?.requiresAuth === true,
      siteEnabled: pub?.siteEnabled === true,
      // Website-Logo (Phase C2): oeffentliche URL, kein Secret
      logoUrl: pub?.logoUrl,
      // Galerie-Texte aus den Public-Settings (oeffentlicher Inhalt, keine Secrets)
      gallery: texte?.gallery,
      // G5: Mitreden-Band des gefuehrten Profils (oeffentlicher Inhalt)
      mitreden: texte?.mitreden,
      // Welle S2: Design-Profil der Landingpage (Farben/Schriften, kein Secret)
      siteTheme: pub?.siteTheme,
      // ADR 0012: ob Besucher die Sterne-Zahl sehen (Schalter, kein Secret)
      starCountsPublic: pub?.starCountsPublic === true,
      // Teppich T2: Teppich der Dokumente hinter der Fragen-Sektion der Website (Schalter, kein Secret)
      carpetEnabled: pub?.carpetEnabled === true,
      // Chat-Config ist bereits öffentlich sicher (keine Secrets)
      chat: library.config?.chat,
    };

    return NextResponse.json({ library: safeLibrary });
  } catch (error) {
    console.error('[API] Fehler beim Abrufen der öffentlichen Library:', error);
    return NextResponse.json(
      { error: 'Fehler beim Abrufen der Library' },
      { status: 500 }
    );
  }
}

