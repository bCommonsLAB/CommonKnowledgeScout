import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { countIndexBreakdown, findMetaLibraryIds } from '@/lib/repositories/index-abschnitte-repo'
import { parseFacetDefs, buildFilterFromQuery } from '@/lib/chat/dynamic-facets'
import { explorerGate } from '@ks/module-explorer'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import { f, type IndexFilter } from '@/lib/repositories/index-filter'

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

    const ort = indexOrtFuer(ctx.library)

    // Scope bestimmen: library (Default), user, all
    const urlObj = new URL(_request.url)
    const scopeParam = urlObj.searchParams.get('scope')
    const debugParam = urlObj.searchParams.get('debug')
    const scope: 'library' | 'user' | 'all' = scopeParam === 'user' ? 'user' : scopeParam === 'all' ? 'all' : 'library'
    const wantDebug = debugParam === '1' || debugParam === 'true'

    // Basis-Filter für Scope
    const baseFilter: IndexFilter = []
    if (scope === 'user') {
      baseFilter.push(f.gleich('libraryId', libraryId), f.gleich('user', userEmail))
    } else if (scope === 'library') {
      baseFilter.push(f.gleich('libraryId', libraryId))
    }

    // Dynamisch Facetten-Filter aus Query-Parametern extrahieren
    const defs = parseFacetDefs(ctx.library)
    const builtin = buildFilterFromQuery(urlObj, defs)
    // Je Facette „einer der Werte" (MongoDB: `{ $in: [...] }` wie bisher)
    for (const def of defs) {
      const werte = builtin[def.metaKey]
      if (werte) baseFilter.push(f.einer(def.metaKey, werte))
    }

    // Zähle Meta-Dokumente, Kapitel, Abschnitte und eindeutige Dokumente
    const zaehlung = await countIndexBreakdown(ort, baseFilter)

    const breakdown = {
      doc: zaehlung.meta,
      chapterSummary: zaehlung.chapterSummary,
      chunk: zaehlung.chunk,
      uniqueDocs: zaehlung.uniqueDocs,
    }

    let diag: Record<string, unknown> | undefined
    if (wantDebug) {
      // Debug-Info: Prüfe libraryId-Konsistenz
      const metaDocs = await findMetaLibraryIds(ort, baseFilter, 100)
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
      info: { collectionName: ort.sammlung, scope },
      totals: { docs: breakdown.uniqueDocs, chunks: breakdown.chunk },
      breakdown,
      ...(diag ? { diag } : {}),
    })
  } catch {
    return NextResponse.json({ error: 'Interner Fehler' }, { status: 500 })
  }
}


