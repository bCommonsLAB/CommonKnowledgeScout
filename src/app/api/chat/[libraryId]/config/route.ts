import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@clerk/nextjs/server'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { getLocale } from '@ks/i18n'
import { explorerGate } from '@ks/module-explorer'
import { antwortArtenAus } from '@ks/contracts'
import { localizeChatTexts, localizeFacetDefs, localizePublicTexts } from '@/lib/public-texts/localize-library-texts'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ libraryId: string }> }
) {
  // Site-Gate (Modul-Landkarte §3): Ist `explorer` fuer diese Site
  // nicht aktiv, antwortet die Route mit 404.
  const gated = explorerGate(request)
  if (gated) return gated

  try {
    const t0 = Date.now()
    const { libraryId } = await params
    const { userId } = await auth()
    const user = await currentUser()
    const userEmail = user?.emailAddresses?.[0]?.emailAddress || ''
    
    // Lese Locale aus Accept-Language Header (für Client-Text-Generierung)
    const acceptLanguage = request.headers.get('accept-language') || undefined
    const cookieLocale = request.cookies.get('locale')?.value
    const locale = getLocale(undefined, cookieLocale, acceptLanguage)
    
    // Debug-Logging
    // eslint-disable-next-line no-console
    console.log('[chat/config] GET', { libraryId, hasUserId: !!userId, userEmail, locale })

    // Chat-Kontext laden (nutzt userEmail für nicht-öffentliche Bibliotheken)
    const ctx = await loadLibraryChatContext(userEmail, libraryId)
    if (!ctx) return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })

    // Zugriff: wenn nicht public, Auth erforderlich
    if (!ctx.library.config?.publicPublishing?.isPublic && !userId) {
      return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    }

    // ADR 0013: Besucher-Texte in der Fassung der Oberflaechensprache
    const chatTexte = localizeChatTexts(ctx.chat, locale)
    const pub = ctx.library.config?.publicPublishing
    const pubTexte = localizePublicTexts(pub, locale)
    const response = {
      library: { id: ctx.library.id, label: ctx.library.label },
      config: {
        placeholder: chatTexte.placeholder,
        maxChars: ctx.chat.maxChars,
        maxCharsWarningMessage: chatTexte.maxCharsWarningMessage,
        footerText: chatTexte.footerText,
        companyLink: ctx.chat.companyLink,
        // Gallery-Config inkl. detailViewType; Facetten-Bezeichnungen in der Oberflaechensprache
        gallery: ctx.chat.gallery ? { ...ctx.chat.gallery, facets: localizeFacetDefs(ctx.chat.gallery.facets, locale) } : undefined,
        targetLanguage: ctx.chat.targetLanguage,
        character: ctx.chat.character,
        accessPerspective: ctx.chat.accessPerspective,
        socialContext: ctx.chat.socialContext,
        genderInclusive: ctx.chat.genderInclusive,
        userPreferences: ctx.chat.userPreferences,
      },
      // Art der Antwort (01.12.2026): Regelsaetze MIT Bezeichnung fuer die Auswahl der Fragen-Sektion —
      // nur Name, Bezeichnung und Erklaerung, nie der Regeltext.
      antwortArten: antwortArtenAus(ctx.chat.antwortregelnVarianten, locale),
      // Public-Publishing-Daten (inkl. Gallery- und Story-Texte, ohne API-Key)
      publicPublishing: pub && pubTexte ? {
        slugName: pub.slugName,
        publicName: pubTexte.publicName,
        description: pubTexte.description,
        icon: pub.icon,
        isPublic: pub.isPublic,
        gallery: pubTexte.gallery,
        story: pubTexte.story,
        // Teppich T2: Teppich der Dokumente hinter der Fragen-Sektion (Schalter, kein Secret); fehlend => false
        carpetEnabled: pub.carpetEnabled === true,
        // API-Key nicht an Client senden
      } : undefined,
    }
    // eslint-disable-next-line no-console
    console.log('[chat/config] OK', { ms: Date.now() - t0, facets: Array.isArray((ctx.chat as { gallery?: { facets?: unknown[] } } | undefined)?.gallery?.facets) ? (ctx.chat as { gallery?: { facets?: unknown[] } }).gallery!.facets!.length : 0 })
    return NextResponse.json(response)
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[chat/config] ERROR', err)
    const msg = err instanceof Error ? err.message : 'Interner Fehler'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}


