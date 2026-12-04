import { auth, currentUser } from '@clerk/nextjs/server'
import { NextRequest, NextResponse } from 'next/server'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { buildFilterFromQuery } from '@/lib/chat/dynamic-facets'
import { resolveFacetScope } from '@/lib/chat/facet-scope'
import { aggregateFacets, distinctViewTypes, getCollectionNameForLibrary } from '@/lib/repositories/vector-repo'
import { maybePublicationFilter } from '@/lib/chat/publication-filter'
import { isValidDetailViewType } from '@/lib/detail-view-types/registry'
import { getDetailViewType } from '@ks/contracts'
import { explorerGate } from '@ks/module-explorer'
import { isCoCreatorOrOwner } from '@/lib/repositories/library-members-repo'
import { sternFilterAnhaengen, sternFilterAusQuery } from '@/lib/documents/stern-filter'
import { sortiereFacettenWerte } from '@/lib/chat/facet-sortierung'
import { facetValueLabels, localizeFacetDefs, requestLocale } from '@/lib/public-texts/localize-library-texts'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ libraryId: string }> }) {
  // Site-Gate (Modul-Landkarte §3): Ist `explorer` fuer diese Site
  // nicht aktiv, antwortet die Route mit 404.
  const gated = explorerGate(_req)
  if (gated) return gated

  try {
    const { userId } = await auth()
    const { libraryId } = await params
    const user = await currentUser()
    const userEmail = user?.emailAddresses?.[0]?.emailAddress || ''

    // Chat-Kontext laden (nutzt userEmail für nicht-öffentliche Bibliotheken)
    const ctx = await loadLibraryChatContext(userEmail, libraryId)
    if (!ctx) return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })

    // Zugriff: wenn nicht public, Auth erforderlich
    if (!ctx.library.config?.publicPublishing?.isPublic && !userId) {
      return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    }

    const libraryKey = getCollectionNameForLibrary(ctx.library)
    const url = new URL(_req.url)

    // A4a — Typ als Leitfilter: optionaler `detailViewType`-Parameter scoped die
    // Facetten (gemeinsam ohne Wahl, typ-spezifisch mit Wahl) + filtert streng.
    const selectedTypeRaw = url.searchParams.get('detailViewType')
    const selectedType = selectedTypeRaw && selectedTypeRaw.trim() ? selectedTypeRaw.trim() : null
    if (selectedType && !isValidDetailViewType(selectedType)) {
      return NextResponse.json({ error: `Unbekannter detailViewType „${selectedType}".` }, { status: 400 })
    }
    // Exclude-Filter (Gegenstueck zur /docs-Route): schliesst einen Typ aus,
    // z.B. `website` in der oeffentlichen Slug-Galerie. Ohne diesen Ausschluss
    // sah die Facetten-Route weiterhin ZWEI Typen, obwohl die Liste nur einen
    // zeigte — und die Regel „gemeinsame Facetten" lieferte eine leere Sidebar
    // (Befund 30.09.2026, Library mit Website-Seiten).
    const excludeTypeRaw = url.searchParams.get('excludeDetailViewType')
    const excludeType = excludeTypeRaw && excludeTypeRaw.trim() ? excludeTypeRaw.trim() : null
    if (excludeType && !isValidDetailViewType(excludeType)) {
      return NextResponse.json({ error: `Unbekannter detailViewType „${excludeType}".` }, { status: 400 })
    }
    const libraryDefaultType = getDetailViewType({}, ctx.library.config?.chat)
    // Immer die vorhandenen Typen ermitteln: dienen als Leitfilter-Optionen (UI)
    // UND als Basis fuer die gemeinsamen Facetten (ohne Typ-Wahl). Ein
    // ausgeschlossener Typ zaehlt in beidem nicht mit.
    const availableViewTypes = (await distinctViewTypes(libraryKey, libraryId)).filter(
      (vt) => vt !== excludeType,
    )
    const scope = resolveFacetScope({
      library: ctx.library,
      selectedType,
      presentTypes: selectedType ? [] : availableViewTypes,
      libraryDefaultType,
    })

    // Alle (gescopten) Definitionen: für buildFilterFromQuery (auch unsichtbare Facetten)
    const defs = scope.defs
    // Nur sichtbare Facetten: Sidebar/„Filter“-Navigation entspricht „Sichtbar“ in Story-Config
    const visibleDefs = defs.filter((d) => d.visible)

    // Filter aus Query-Parametern extrahieren (konsistent mit /docs Route).
    // Disjunctive faceting (Befund 2026-07-13): die Facetten-AUSWAHL wird
    // getrennt uebergeben — beim Zaehlen einer Facette gelten alle Auswahlen
    // ausser der eigenen. Sonst filtert sich eine Single-Wert-Facette nach dem
    // ersten Klick selbst leer und Multi-Select ist im UI unmoeglich.
    const builtin = buildFilterFromQuery(url, defs)
    const facetSelections: Record<string, unknown> = {}
    for (const def of defs) {
      if (builtin[def.metaKey]) {
        facetSelections[def.metaKey] = builtin[def.metaKey]
      }
    }

    // Facetten-unabhaengige Basis-Bedingungen (gelten fuer ALLE Gruppen).
    const filter: Record<string, unknown> = {}

    // A4a: strenger Typ-Filter (nur bei gewaehltem Typ). Per $and anhaengen,
    // damit ein eventuelles $or (Default-Typ-Einbezug) nichts ueberschreibt.
    if (scope.typeFilter) {
      const existing = Array.isArray(filter.$and) ? filter.$and : []
      filter.$and = [...existing, scope.typeFilter]
    }
    // Ausgeschlossener Typ: auch aus den Zaehlwerten nehmen, damit die
    // Facetten-Zahlen zur Galerie-Liste passen (beide Ablagen pruefen, wie /docs).
    if (excludeType) {
      const existing = Array.isArray(filter.$and) ? filter.$and : []
      filter.$and = [
        ...existing,
        { detailViewType: { $ne: excludeType } },
        { 'docMetaJson.detailViewType': { $ne: excludeType } },
      ]
    }

    // Doc-Publication: Drafts werden bei nicht-Owner-Sichten aus den Facetten-
    // Counts ausgeschlossen, damit Filter-Zaehler konsistent zur Galerie-Liste sind.
    const pubFilter = await maybePublicationFilter(libraryId, userEmail || null)
    if (pubFilter) Object.assign(filter, pubFilter)

    // ADR 0012: `starred=<k>` wie in der Docs-Route, damit die Facetten-Zahlen
    // zur gefilterten Liste passen.
    const isMember = userEmail ? await isCoCreatorOrOwner(libraryId, userEmail) : false
    const starCountsPublic = ctx.library.config?.publicPublishing?.starCountsPublic === true
    const sternFilter = await sternFilterAusQuery(url, { libraryId, isMember, starCountsPublic })
    if (!sternFilter.ok) {
      return NextResponse.json({ error: sternFilter.error }, { status: sternFilter.status })
    }
    sternFilterAnhaengen(filter, sternFilter.fileIds)

    const counts = await aggregateFacets(
      libraryKey,
      libraryId,
      filter,
      visibleDefs.map((d) => ({ metaKey: d.metaKey, type: d.type, label: d.label })),
      facetSelections
    )
    // ADR 0013: Bezeichnung der Facette und ihrer Werte in der Oberflaechensprache;
    // `value` bleibt der kanonische Filterwert (URL und Index unveraendert).
    const locale = requestLocale(_req)
    const rohFacetten = ctx.library.config?.chat?.gallery?.facets
    const sprachFacetten = localizeFacetDefs(rohFacetten, locale)
    const out = visibleDefs.map((d) => {
      const options = counts[d.metaKey] || []
      // Reihenfolge, Richtung und Obergrenze je Facette (facet-sortierung.ts).
      const limited = sortiereFacettenWerte(options, d)
      const roh = rohFacetten?.find((f) => f.metaKey === d.metaKey)
      const labels = facetValueLabels(roh, locale)
      const mitLabel = labels.size === 0 ? limited : limited.map((o) => {
        const label = labels.get(String(o.value))
        return label ? { ...o, label } : o
      })
      const label = sprachFacetten?.find((f) => f.metaKey === d.metaKey)?.label || d.label || d.metaKey
      return { metaKey: d.metaKey, label, type: d.type, options: mitLabel, columns: d.columns || 1 }
    })
    // A4a: vorhandene Typen + aktuelle Wahl mitliefern (UI-Leitfilter).
    return NextResponse.json(
      { facets: out, viewTypes: availableViewTypes, selectedViewType: scope.selectedType },
      { status: 200 },
    )
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unbekannter Fehler'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}


