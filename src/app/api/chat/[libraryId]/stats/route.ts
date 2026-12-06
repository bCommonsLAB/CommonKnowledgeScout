import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { getCollectionNameForLibrary } from '@/lib/repositories/vector-repo'
import { countIndexBreakdown, findMetaLibraryIds } from '@/lib/repositories/index-abschnitte-repo'
import { parseFacetDefs, buildFilterFromQuery } from '@/lib/chat/dynamic-facets'
import { explorerGate } from '@ks/module-explorer'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ libraryId: string }> }
) {
  // Site-Gate (Modul-Landkarte §3): Ist `explorer` fuer diese Site
  // nicht aktiv, antwortet die Route mit 404.
  const gated = explorerGate(_request)
  if (gated) return gated

  try {
    const { libraryId } = await params
    const { userId } = await auth()
    const user = await currentUser()
    const userEmail = user?.emailAddresses?.[0]?.emailAddress || ''

    // Für öffentliche Libraries: Erlaube Zugriff ohne Auth
    // Prüfe zuerst, ob Library öffentlich ist
    const ctx = await loadLibraryChatContext(userEmail || '', libraryId)
    if (!ctx) {
      return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
    }

    // Wenn nicht öffentlich und nicht authentifiziert: Fehler
    if (!ctx.library.config?.publicPublishing?.isPublic && (!userId || !userEmail)) {
      return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    }

    const libraryKey = getCollectionNameForLibrary(ctx.library)

    // Scope bestimmen: library (Default), user, all
    const urlObj = new URL(_request.url)
    const scopeParam = urlObj.searchParams.get('scope')
    const debugParam = urlObj.searchParams.get('debug')
    const scope: 'library' | 'user' | 'all' = scopeParam === 'user' ? 'user' : scopeParam === 'all' ? 'all' : 'library'
    const wantDebug = debugParam === '1' || debugParam === 'true'

    // Basis-Filter für Scope
    const baseFilter: Record<string, unknown> = {}
    if (scope === 'user') {
      baseFilter.libraryId = libraryId
      baseFilter.user = userEmail
    } else if (scope === 'library') {
      baseFilter.libraryId = libraryId
    }

    // Dynamisch Facetten-Filter aus Query-Parametern extrahieren
    const defs = parseFacetDefs(ctx.library)
    const builtin = buildFilterFromQuery(urlObj, defs)
    // buildFilterFromQuery liefert bereits MongoDB-Format ({ $in: [...] })
    // Füge alle Facetten-Filter dynamisch hinzu
    for (const def of defs) {
      if (builtin[def.metaKey]) {
        baseFilter[def.metaKey] = builtin[def.metaKey]
      }
    }

    // Zähle Meta-Dokumente, Kapitel, Abschnitte und eindeutige Dokumente
    const zaehlung = await countIndexBreakdown(libraryKey, baseFilter)

    const breakdown = {
      doc: zaehlung.meta,
      chapterSummary: zaehlung.chapterSummary,
      chunk: zaehlung.chunk,
      uniqueDocs: zaehlung.uniqueDocs,
    }

    let diag: Record<string, unknown> | undefined
    if (wantDebug) {
      // Debug-Info: Prüfe libraryId-Konsistenz
      const metaDocs = await findMetaLibraryIds(libraryKey, baseFilter, 100)
      let match = 0, missing = 0, other = 0
      for (const doc of metaDocs) {
        const lid = doc.libraryId
        if (typeof lid === 'string') {
          if (lid === libraryId) match += 1
          else other += 1
        } else missing += 1
      }
      diag = { docLibraryMatch: match, docMissingLibraryId: missing, docOtherLibraryId: other }
    }

    return NextResponse.json({
      ok: true,
      indexExists: true,
      info: { collectionName: libraryKey, scope },
      totals: { docs: breakdown.uniqueDocs, chunks: breakdown.chunk },
      breakdown,
      ...(diag ? { diag } : {}),
    })
  } catch {
    return NextResponse.json({ error: 'Interner Fehler' }, { status: 500 })
  }
}


