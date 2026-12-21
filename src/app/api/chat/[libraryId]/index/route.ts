import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { getVectorSearchIndexDefinition, getVectorCollectionName, VECTOR_SEARCH_INDEX_NAME, clearVectorSearchIndexCache } from '@/lib/repositories/vector-repo'
import { dropVectorIndex, ensureVectorIndex, HINWEIS_EXAKTE_SUCHE, vektorSuchArt } from '@/lib/repositories/vector-index-verwaltung'
import { getEmbeddingDimensionForModel } from '@/lib/chat/config'
import { einrichtenRechtAntwort } from '@/lib/library-access/einrichten-recht'

/**
 * DELETE /api/chat/[libraryId]/index
 * Löscht den Vector Search Index für die Library. Stufe einrichten (BR6).
 * Der Index kann anschließend mit POST neu erstellt werden.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ libraryId: string }> }
) {
  try {
    const { libraryId } = await params
    const { userId } = await auth()
    const user = await currentUser()
    const userEmail = user?.emailAddresses?.[0]?.emailAddress

    if (!userId || !userEmail) {
      return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    }

    // BR6: Index loeschen ist Begleiten (Stufe einrichten); vorher reichte Lesezugang.
    const verweigert = await einrichtenRechtAntwort(userEmail, libraryId, 'Den Suchindex löschen')
    if (verweigert) return verweigert

    // Library-Kontext laden
    const ctx = await loadLibraryChatContext(userEmail, libraryId)
    if (!ctx) {
      return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
    }

    // Unter postgres (P6): kein Suchindex, also nichts anzulegen oder zu loeschen.
    if ((await vektorSuchArt()) === 'exakt') {
      return NextResponse.json({ status: 'exakteSuche', message: HINWEIS_EXAKTE_SUCHE })
    }

    const libraryKey = getVectorCollectionName(ctx.library)

    try {
      // Index löschen über MongoDB Atlas Search API (dropSearchIndex, sonst db.command)
      await dropVectorIndex(libraryKey)

      // Cache leeren, damit der Index beim nächsten Erstellen nicht übersprungen wird
      clearVectorSearchIndexCache(libraryKey)
      console.log(`[index/route] Index gelöscht und Cache geleert für Collection "${libraryKey}"`)

      return NextResponse.json({
        status: 'deleted',
        index: {
          name: VECTOR_SEARCH_INDEX_NAME,
        },
      })
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err)
      
      // Prüfe ob Index nicht existiert (dann ist Löschen erfolgreich)
      if (errorMsg.includes('not found') || errorMsg.includes('does not exist')) {
        return NextResponse.json({
          status: 'not_found',
          message: 'Index existiert nicht',
          index: {
            name: VECTOR_SEARCH_INDEX_NAME,
          },
        })
      }
      
      throw err
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Interner Fehler'
    console.error('[index/route] Fehler beim Löschen des Index:', msg)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

/**
 * POST /api/chat/[libraryId]/index
 * Erstellt den Vector Search Index für die Library.
 * Der Index wird automatisch mit allen konfigurierten Facetten erstellt.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ libraryId: string }> }
) {
  try {
    const { libraryId } = await params
    const { userId } = await auth()
    const user = await currentUser()
    const userEmail = user?.emailAddresses?.[0]?.emailAddress

    if (!userId || !userEmail) {
      return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    }

    // BR6: Index anlegen ist Begleiten (Stufe einrichten); vorher reichte Lesezugang.
    const verweigert = await einrichtenRechtAntwort(userEmail, libraryId, 'Den Suchindex anlegen')
    if (verweigert) return verweigert

    // Library-Kontext laden
    const ctx = await loadLibraryChatContext(userEmail, libraryId)
    if (!ctx) {
      return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
    }

    // Unter postgres (P6): kein Suchindex, also nichts anzulegen oder zu loeschen.
    if ((await vektorSuchArt()) === 'exakt') {
      return NextResponse.json({ status: 'exakteSuche', message: HINWEIS_EXAKTE_SUCHE })
    }

    const dimension = getEmbeddingDimensionForModel(ctx.library.config?.chat)
    const libraryKey = getVectorCollectionName(ctx.library)
    
    console.log(`[index/route] ========== Index anlegen angefordert ==========`)
    console.log(`[index/route] libraryId: ${libraryId}`)
    console.log(`[index/route] Collection (libraryKey): ${libraryKey}`)
    console.log(`[index/route] Dimension: ${dimension}`)
    console.log(`[index/route] Nächster Schritt: Cache leeren, dann getVectorCollection() → ensureVectorSearchIndex() → createSearchIndexes an MongoDB`)
    console.log(`[index/route] ================================================`)
    
    // Cache leeren, damit Index definitiv neu erstellt wird (falls vorher gelöscht wurde)
    clearVectorSearchIndexCache(libraryKey)
    console.log(`[index/route] Cache geleert für Collection "${libraryKey}", erstelle Index neu`)
    
    try {
      // Index wird automatisch erstellt durch getVectorCollection()
      // (ruft ensureVectorSearchIndex() auf, das jetzt den Index prüft und erstellt)
      console.log(`[index/route] Rufe getVectorCollection() auf → dabei wird createSearchIndexes an MongoDB gesendet (siehe [vector-repo] Logs)`)
      await ensureVectorIndex(libraryKey, dimension, ctx.library)
      console.log(`[index/route] getVectorCollection() zurück; Verifizierung ob Index in listSearchIndexes erscheint...`)
      
      // Warte etwas, damit MongoDB den Index registrieren kann
      await new Promise(resolve => setTimeout(resolve, 2000))
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error)
      const errorStack = error instanceof Error ? error.stack : undefined
      console.error(`[index/route] Fehler beim Erstellen des Index über getVectorCollection():`, {
        error: errorMsg,
        stack: errorStack,
        libraryKey,
        dimension,
      })
      throw new Error(`Fehler beim Erstellen des Vector Search Index: ${errorMsg}`)
    }

    // Prüfe ob Index jetzt existiert
    const indexDef = await getVectorSearchIndexDefinition(libraryKey, dimension, ctx.library)

    if (indexDef) {
      console.log(`[index/route] Index erfolgreich erstellt/gefunden:`, {
        name: indexDef.name,
        status: indexDef.status,
        isActualDefinition: indexDef.isActualDefinition
      })
      return NextResponse.json({
        status: indexDef.status === 'READY' || indexDef.status === 'ACTIVE' ? 'exists' : 'created',
        index: {
          name: indexDef.name,
          status: indexDef.status,
        },
      })
    }

    // Index wurde nicht gefunden – entweder noch in Erstellung oder Cluster unterstützt keine Suchindizes (z. B. M0)
    console.warn(`[index/route] Index wurde nicht gefunden nach Erstellung für Collection "${libraryKey}"`)
    return NextResponse.json({
      status: 'creating',
      index: {
        name: VECTOR_SEARCH_INDEX_NAME,
        status: 'INITIAL_SYNC',
      },
      message:
        'Index wird erstellt, kann einige Minuten dauern. ' +
        'Falls in MongoDB Compass unter "Search Indexes" dauerhaft "No search indexes yet" steht: ' +
        'Atlas Search ist nur auf kostenpflichtigen Clustern (M2 oder höher) verfügbar, nicht auf M0 (Free) oder Flex.',
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Interner Fehler'
    console.error('[index/route] Fehler beim Erstellen des Index:', msg)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

