import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { LibraryService } from '@/lib/services/library-service'
import { localizePublicTexts, requestLocale } from '@/lib/public-texts/localize-library-texts'
import { canReadLibrary } from '@/lib/repositories/library-members-repo'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * GET /api/library/explore-by-slug/[slug]
 * Lädt Library-Metadaten für Explore nach Slug für Teilnehmende der Library
 * (Owner, Co-Creators, Leserinnen — jede Person mit Lesezugang, `canReadLibrary`).
 * Ermöglicht Draft-Test der Startseite, bevor `isPublic` aktiv ist; seit BR8
 * sehen auch Leserinnen die Website eines Wir-Raums und dürfen dort fragen.
 * Entwürfe bleiben Mitgestaltenden vorbehalten (Docs-Routen, `canSeeDrafts`).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    }

    const user = await currentUser()
    const userEmail = user?.emailAddresses?.[0]?.emailAddress || ''
    if (!userEmail) {
      return NextResponse.json({ error: 'Keine E-Mail-Adresse' }, { status: 400 })
    }

    const { slug } = await params
    if (!slug) {
      return NextResponse.json({ error: 'Slug fehlt' }, { status: 400 })
    }

    const libraryService = LibraryService.getInstance()
    const library = await libraryService.getLibraryByPublishingSlug(slug)
    if (!library) {
      return NextResponse.json({ error: 'Library nicht gefunden' }, { status: 404 })
    }

    const allowed = await canReadLibrary(library.id, userEmail)
    if (!allowed) {
      return NextResponse.json({ error: 'Keine Berechtigung' }, { status: 403 })
    }

    const pub = library.config?.publicPublishing
    // ADR 0014: Besucher-Texte in der Fassung der Oberflaechensprache
    const texte = localizePublicTexts(pub, requestLocale(request))
    const safeLibrary = {
      id: library.id,
      label: texte?.publicName || library.label,
      slugName: pub?.slugName || slug,
      description: texte?.description,
      icon: pub?.icon,
      requiresAuth: pub?.requiresAuth === true,
      isPublic: pub?.isPublic === true,
      chat: library.config?.chat,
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
      exploreContext: 'member' as const,
    }

    return NextResponse.json({ library: safeLibrary })
  } catch (error) {
    console.error('[explore-by-slug] Fehler:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Interner Fehler' },
      { status: 500 }
    )
  }
}
