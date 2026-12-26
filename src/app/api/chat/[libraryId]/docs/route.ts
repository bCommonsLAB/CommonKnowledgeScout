import { auth, currentUser } from '@/lib/auth/server'
import { darfGruppieren } from '@/lib/documents/gruppier-felder'
import { NextRequest, NextResponse } from 'next/server'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { buildFilterFromQuery } from '@/lib/chat/dynamic-facets'
import { baueSuchFilter } from '@/lib/chat/docs-suchfilter'
import { resolveFacetScope } from '@/lib/chat/facet-scope'
import { findDocs, findDocsGrouped, distinctViewTypes } from '@/lib/repositories/vector-repo'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import { auswahlAlsFilter, f } from '@/lib/repositories/index-filter'
import { findMetaDoc } from '@/lib/repositories/index-meta-lesen'
import { maybePublicationFilter } from '@/lib/chat/publication-filter'
import { isValidDetailViewType, getSummableFields } from '@/lib/detail-view-types/registry'
import { aggregateDocFieldSums } from '@/lib/repositories/vector-repo-sums'
import { getDetailViewType } from '@ks/contracts'
import { isCoCreatorOrOwner } from '@/lib/repositories/library-members-repo'
import { resolveColumnSort } from '@/lib/documents/column-sort'
import { buildGallerySort } from '@/lib/documents/gallery-sort'
import { getPreferredUserEmail } from '@/lib/auth/user-email'
import { sortStarsPruefen, sternFilterAnhaengen, sternFilterAusQuery } from '@/lib/documents/stern-filter'
import { explorerGate } from '@ks/module-explorer'
import { ladeLinkWebsiteKontext } from '@/lib/chat/link-website-kontext'
import { getRequestHost } from '@ks/shell'
import { LINK_SICHT_NUR_SEITEN, LINK_SICHT_TYP } from '@/lib/website/link-sicht'
import { DETAIL_VIEW_TYPE_PATH } from '@/lib/chat/facet-scope'

export async function GET(req: NextRequest, { params }: { params: Promise<{ libraryId: string }> }) {
  // Site-Gate (Modul-Landkarte §3): Ist `explorer` fuer diese Site
  // nicht aktiv, antwortet die Route mit 404.
  const gated = explorerGate(req)
  if (gated) return gated

  try {
    const { libraryId } = await params
    
    // Rate-Limiting-Schutz: Versuche auth() und currentUser() mit Fehlerbehandlung
    let userId: string | null = null
    let userEmail = ''
    
    try {
      const authResult = await auth()
      userId = authResult.userId || null
      
      if (userId) {
        const user = await currentUser()
        // Normalisierte Variante (lower-case, getrimmt). Wird ans Repo durchgereicht
        // und als Voter-Match-Schluessel im $lookup genutzt.
        userEmail = getPreferredUserEmail(user)
      }
    } catch (authError) {
      // Rate Limit Error: Loggen aber nicht abbrechen (für öffentliche Libraries)
      const isRateLimit = authError && typeof authError === 'object' && 'status' in authError && authError.status === 429
      if (isRateLimit) {
        console.warn('[API] Clerk Rate Limit beim Laden der Dokumente, versuche ohne Auth fortzufahren')
        // Für öffentliche Libraries können wir ohne Auth fortfahren
      } else {
        // Andere Auth-Fehler: Weiterwerfen
        throw authError
      }
    }

    // Chat-Kontext laden (nutzt userEmail für nicht-öffentliche Bibliotheken)
    let ctx = await loadLibraryChatContext(userEmail, libraryId)
    // BR8: Ohne Zugang (anonym oder nicht Mitglied) nur die Website-Seiten eines
    // Wir-Raums, dessen Website ueber den Link sichtbar ist — sonst nichts.
    let nurWebsite = false
    if (!ctx) {
      ctx = await ladeLinkWebsiteKontext(libraryId, getRequestHost(req))
      nurWebsite = ctx !== null
    }
    if (!ctx) return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })

    // Zugriff: wenn nicht public, Auth erforderlich (Ausnahme: Link-Sicht, oben)
    if (!ctx.library.config?.publicPublishing?.isPublic && !userId && !nurWebsite) {
      return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    }

    const url = new URL(req.url)
    if (nurWebsite && (url.searchParams.get('detailViewType') ?? '').trim() !== LINK_SICHT_TYP) {
      return NextResponse.json({ error: LINK_SICHT_NUR_SEITEN }, { status: 403 })
    }
    const ort = indexOrtFuer(ctx.library)

    // A4a — Typ als Leitfilter: optionaler `detailViewType`-Parameter scoped die
    // Facetten + filtert die Liste streng auf den gewaehlten Typ.
    const selectedTypeRaw = url.searchParams.get('detailViewType')
    const selectedType = selectedTypeRaw && selectedTypeRaw.trim() ? selectedTypeRaw.trim() : null
    if (selectedType && !isValidDetailViewType(selectedType)) {
      return NextResponse.json({ error: `Unbekannter detailViewType „${selectedType}".` }, { status: 400 })
    }
    const libraryDefaultType = getDetailViewType({}, ctx.library.config?.chat)

    // Exclude-Filter: schliesst einen detailViewType aus der Liste aus (z.B.
    // `website` in der oeffentlichen Slug-Galerie — Website-Docs sind
    // strukturell fuer die Landingpage/das Menue, kein Galerie-Inhalt).
    const excludeTypeRaw = url.searchParams.get('excludeDetailViewType')
    const excludeType = excludeTypeRaw && excludeTypeRaw.trim() ? excludeTypeRaw.trim() : null
    if (excludeType && !isValidDetailViewType(excludeType)) {
      return NextResponse.json({ error: `Unbekannter detailViewType „${excludeType}".` }, { status: 400 })
    }

    // D12n: Der ausgeschlossene Typ zaehlt nicht zu den vorhandenen Typen — wie
    // in der Facetten-Route. Sonst bleiben ohne Typwahl nur die Facetten uebrig,
    // die ALLE Typen teilen (bei Website + Klimamassnahme: keine), und ein
    // gesetzter Facettenfilter fiel still weg (Liste und `total` ungefiltert).
    const presentTypes = selectedType
      ? []
      : (await distinctViewTypes(ort)).filter((vt) => vt !== excludeType)
    const scope = resolveFacetScope({ library: ctx.library, selectedType, presentTypes, libraryDefaultType })
    const defs = scope.defs

    // PERFORMANCE: Index-Erstellung zur Laufzeit entfernen
    // await ensureFacetIndexes(libraryKey, defs)
    const builtin = buildFilterFromQuery(url, defs)
    // Facetten-Auswahl je Feld „einer der Werte" (shortTitle → docMetaJson.shortTitle)
    const filter = auswahlAlsFilter(builtin)

    // A4a: strenger Typ-Filter (nur bei gewaehltem Typ). Per $and anhaengen,
    // damit ein eventuelles $or (Default-Typ-Einbezug / Suche) erhalten bleibt.
    if (scope.typeFilter) filter.push(f.und(scope.typeFilter))
    // BR8: Link-Sicht streng auf Website-Seiten — auch wenn `website` der
    // Vorgabetyp der Library waere (dann nimmt `typeFilter` Dokumente ohne Typ mit).
    if (nurWebsite) filter.push(f.gleich(DETAIL_VIEW_TYPE_PATH, LINK_SICHT_TYP))

    // Exclude-Filter anhaengen: prueft beide Ablagen (Top-Level + docMetaJson),
    // da der Typ in beiden liegen kann.
    if (excludeType) {
      filter.push(f.und(
        [f.ungleich('detailViewType', excludeType)],
        [f.ungleich('docMetaJson.detailViewType', excludeType)],
      ))
    }

    // Prüfe, ob Image-URLs mitgeladen werden sollen (für Kompatibilität)
    const includeImageUrls = url.searchParams.get('includeImageUrls') === 'true'
    
    // Pagination params (flache Liste)
    const limitParam = url.searchParams.get('limit')
    const skipParam = url.searchParams.get('skip')
    // Default 50 (Performance); hartes Cap 500, damit kein Client beliebig
    // große Payloads anfordern kann (Batch-Loader nutzen limit+skip).
    const parsedLimit = limitParam ? parseInt(limitParam, 10) : 50
    const limit = Math.min(500, Math.max(1, Number.isFinite(parsedLimit) ? parsedLimit : 50))
    const parsedSkip = skipParam ? parseInt(skipParam, 10) : 0
    const skip = Math.max(0, Number.isFinite(parsedSkip) ? parsedSkip : 0)

    // Gruppenweise Pagination (fließendes Scrollen bei Gruppierung nach Handlungsfeld etc.)
    const groupByParam = url.searchParams.get('groupBy')
    const groupOffsetParam = url.searchParams.get('groupOffset')
    const groupsLimitParam = url.searchParams.get('groupsLimit')
    const useGrouped =
      typeof groupByParam === 'string' &&
      groupByParam.length > 0 &&
      groupByParam !== 'none' &&
      typeof groupOffsetParam === 'string' &&
      typeof groupsLimitParam === 'string'
    if (useGrouped && !darfGruppieren(groupByParam, defs, ctx.library.config?.chat?.gallery?.groupByField)) {
      return NextResponse.json({ error: `Nach „${groupByParam}" kann nicht gruppiert werden.` }, { status: 400 })
    }
    const groupOffset = useGrouped ? Math.max(0, parseInt(groupOffsetParam, 10) || 0) : 0
    const groupsLimit = useGrouped ? Math.min(50, Math.max(1, parseInt(groupsLimitParam, 10) || 5)) : 5

    // Suche: derselbe Filter wie in der Bruecke (`dokumente_auflisten`),
    // siehe docs-suchfilter.ts.
    const search = url.searchParams.get('search')
    if (search) {
      filter.push(f.oder(...baueSuchFilter(defs, search)))
    }

    // Doc-Publication: Owner/Moderatoren sehen alle Dokumente, anonyme und
    // nicht-Owner sehen nur Dokumente ohne `publication.status = 'draft'`.
    // Bestandsdokumente OHNE das Feld bleiben sichtbar (lax/backwards-compatible).
    const pubFilter = await maybePublicationFilter(libraryId, userEmail || null)
    if (pubFilter) filter.push(...pubFilter)

    // ADR 0012 (Fokus aus Sternen): Sterne sind Mitglieder-Sache; mit dem
    // Library-Schalter `starCountsPublic` wird die ZAHL oeffentlich (nie die
    // Namen), und `starred=<k>` / `sort=stars` gelten fuer alle.
    const isMember = userEmail ? await isCoCreatorOrOwner(libraryId, userEmail) : false
    const starCountsPublic = ctx.library.config?.publicPublishing?.starCountsPublic === true
    const sortRaw = url.searchParams.get('sort')
    const sortStars = sortStarsPruefen(sortRaw, { isMember, starCountsPublic })
    if (!sortStars.ok) {
      return NextResponse.json({ error: sortStars.error }, { status: sortStars.status })
    }
    // `starred=<k>` serverseitig (mindestens k Sterne) — im Basisfilter, damit
    // `total`, Summen und die Facetten-Route dieselbe Menge sehen.
    const sternFilter = await sternFilterAusQuery(url, { libraryId, isMember, starCountsPublic })
    if (!sternFilter.ok) {
      return NextResponse.json({ error: sternFilter.error }, { status: sternFilter.status })
    }
    sternFilterAnhaengen(filter, sternFilter.fileIds)

    // ?aggregate=sums — Summen additiver Zahlenfelder ueber den GESAMTEN
    // gefilterten Bestand (Tabellen-Fusszeile). Nutzt exakt den oben gebauten
    // Filter (Facetten + Suche + Typ + Publication); Pagination/Sort/GroupBy
    // sind hier bewusst irrelevant. Felder = Positivliste der Registry.
    if (url.searchParams.get('aggregate') === 'sums') {
      const effectiveType = selectedType ?? libraryDefaultType
      const sumFields = getSummableFields(effectiveType)
      if (sumFields.length === 0) {
        return NextResponse.json(
          { error: `Fuer den Typ „${effectiveType}" sind keine Summenfelder definiert.` },
          { status: 400 }
        )
      }
      const sumsResult = await aggregateDocFieldSums(ort, filter, sumFields)
      return NextResponse.json(sumsResult, { status: 200 })
    }

    // Locale fuer Doc-Translations:
    //   1. `x-locale`-Header (durch middleware.ts gesetzt)
    //   2. Fallback aus library.config.translations.fallbackLocale
    //   3. Default 'en'
    // Wird an die Repository-Funktionen weitergereicht, damit dort die
    // Mongo-Projection fuer `docMetaJson.translations.gallery.<locale>` greift.
    const headerLocale = req.headers.get('x-locale') || undefined
    const fallbackLocale = ctx.library.config?.translations?.fallbackLocale || 'en'

    // Voter-Namen und `isFavorite` bekommen nur Mitglieder (Owner + aktive
    // Co-Creator): fuer alle anderen reichen wir keinen userEmail durch; das
    // Repo haengt bei aktivem Schalter dann nur die Zahl an (ADR 0012).
    const memberUserEmail = isMember ? userEmail : ''

    // Default-Sortierung der Library (Settings -> Wissensgalerie): z.B. `date`
    // absteigend statt "zuletzt aktualisiert". URL-Sorts (stars/rating) und
    // Spalten-Sortierung haben weiterhin Vorrang.
    const galleryCfg = ctx.library.config?.chat?.gallery as
      | { defaultSortField?: string; defaultSortDirection?: 'asc' | 'desc' }
      | undefined
    const gallerySort = buildGallerySort({
      rawSort: sortRaw,
      isMember,
      starCountsPublic,
      config: galleryCfg,
      facetDefs: defs,
    })

    // Globale Spalten-Sortierung (Tabellenansicht): sortField/sortDir werden
    // gegen die Facetten-Whitelist validiert; ungültig -> expliziter Fehler
    // (kein Silent Fallback). Nur in der flachen Liste sinnvoll — kombiniert
    // mit gruppenweiser Pagination ist die Anfrage widersprüchlich.
    const columnSortRes = resolveColumnSort(
      url.searchParams.get('sortField'),
      url.searchParams.get('sortDir'),
      defs,
      isMember,
      starCountsPublic,
    )
    if (columnSortRes && !columnSortRes.ok) {
      return NextResponse.json({ error: columnSortRes.error }, { status: columnSortRes.status })
    }
    const columnSort = columnSortRes?.ok ? columnSortRes.spec : undefined
    if (columnSort && useGrouped) {
      return NextResponse.json(
        { error: 'sortField ist nicht mit groupBy kombinierbar (flache Liste anfordern)' },
        { status: 400 }
      )
    }

    // Bei gruppenweiser Pagination: findDocsGrouped nutzen, sonst klassische findDocs
    if (useGrouped) {
      const groupedResult = await findDocsGrouped(ort, filter, {
        groupBy: groupByParam,
        groupOffset,
        groupsLimit,
        sortWithinGroup: gallerySort,
        locale: headerLocale,
        fallbackLocale,
        userEmail: memberUserEmail,
        starCountsPublic,
      })
      return NextResponse.json(
        {
          groups: groupedResult.groups,
          totalGroups: groupedResult.totalGroups,
          // Gesamtzahl aller Dokumente (unabhängig von Pagination) für korrekte Anzeige
          total: groupedResult.totalDocs,
        },
        { status: 200 }
      )
    }

    const result = await findDocs(ort, filter, {
      limit,
      skip,
      // columnSort (Spaltenkopf) hat Vorrang; sonst Config-Default/stars/rating.
      sort: columnSort ? undefined : gallerySort,
      columnSort,
      locale: headerLocale,
      fallbackLocale,
      userEmail: memberUserEmail,
      starCountsPublic,
    })

    // Wenn includeImageUrls=true, lade Image-URLs für alle Dokumente
    // Ansonsten werden sie lazy-loaded über die separate Route
    if (includeImageUrls) {
      const itemsWithImages = await Promise.all(
        result.items.map(async (item) => {
          if (!item.fileId) return item
          
          const doc = await findMetaDoc(ort, item.fileId, {
            _id: 0,
            speakers_image_url: 1,
            'docMetaJson.speakers_image_url': 1,
          })
          
          if (!doc) return item
          
          const toStrArr = (val: unknown): string[] | undefined => {
            if (Array.isArray(val)) {
              return val.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
            }
            if (typeof val === 'string') {
              try {
                const parsed = JSON.parse(val)
                return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0) : undefined
              } catch {
                return undefined
              }
            }
            return undefined
          }
          
          const docMeta = doc.docMetaJson && typeof doc.docMetaJson === 'object' 
            ? doc.docMetaJson as Record<string, unknown> 
            : undefined
          
          const speakersImageUrlTopLevel = toStrArr(doc.speakers_image_url)
          const speakersImageUrlDocMeta = docMeta ? toStrArr(docMeta.speakers_image_url) : undefined
          const speakersImageUrl = speakersImageUrlTopLevel || speakersImageUrlDocMeta || []
          
          return { ...item, speakers_image_url: speakersImageUrl.length > 0 ? speakersImageUrl : undefined }
        })
      )
      
      return NextResponse.json({ items: itemsWithImages, total: result.total }, { status: 200 })
    }
    
    return NextResponse.json({ items: result.items, total: result.total }, { status: 200 })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unbekannter Fehler'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}


