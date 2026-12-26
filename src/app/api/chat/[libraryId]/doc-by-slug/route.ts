import { NextRequest, NextResponse } from 'next/server'
import { ohnePersonen } from '@/lib/urheberschaft/besucher-sicht'
import { canReadLibrary, isModeratorOrOwner } from '@/lib/repositories/library-members-repo'
import { publicationStatusAus } from '@/lib/repositories/chunk-publication-status'
import { auth, currentUser } from '@/lib/auth/server'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { getCollectionNameForLibrary } from '@/lib/repositories/vector-repo'
import { countMetaDocs, findMetaDocBySlug, listMetaDocsForSlugScan } from '@/lib/repositories/index-meta-lesen'
import { canSeeDrafts } from '@/lib/chat/publication-filter'
import { explorerGate } from '@ks/module-explorer'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import { seiteFuerFremde } from '@/lib/website/besucher-seite'

/**
 * GET /api/chat/[libraryId]/doc-by-slug
 * Findet ein Dokument anhand des Slugs (docMetaJson.slug)
 * 
 * Query-Parameter:
 * - slug: Der Slug des Dokuments (erforderlich)
 * 
 * Response:
 * {
 *   fileId: string
 *   fileName?: string
 *   docMetaJson?: Record<string, unknown>
 * }
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ libraryId: string }> }
) {
  // Site-Gate (Modul-Landkarte §3): Ist `explorer` fuer diese Site
  // nicht aktiv, antwortet die Route mit 404.
  const gated = explorerGate(request)
  if (gated) return gated

  try {
    const { libraryId } = await params
    const { userId } = await auth()
    const user = await currentUser()
    const userEmail = user?.emailAddresses?.[0]?.emailAddress || ''

    // Chat-Kontext laden (unterstützt auch öffentliche Libraries ohne Email)
    const ctx = await loadLibraryChatContext(userEmail || '', libraryId)
    if (!ctx) {
      return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
    }

    // Zugriff: wenn nicht public, Auth erforderlich
    if (!ctx.library.config?.publicPublishing?.isPublic && !userId) {
      return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    }

    const url = new URL(request.url)
    const slug = url.searchParams.get('slug')
    console.log('[doc-by-slug] Request:', {
      libraryId,
      slug,
      userEmail: userEmail || 'anonymous',
      isPublic: ctx.library.config?.publicPublishing?.isPublic,
    })
    
    if (!slug) {
      return NextResponse.json({ error: 'slug erforderlich' }, { status: 400 })
    }

    // Verwende Collection-Name aus Config (deterministisch, keine Owner-Email-Ermittlung mehr)
    const libraryKey = getCollectionNameForLibrary(ctx.library)
    const ort = indexOrtFuer(ctx.library)
    console.log('[doc-by-slug] MongoDB Collection:', {
      libraryKey,
    })
    
    // Dokument anhand des Slugs finden (nur Meta-Dokumente)
    // MongoDB unterstützt dot-notation für verschachtelte Felder
    console.log('[doc-by-slug] Suche Dokument mit slug:', slug)
    
    // Prüfe zuerst, wie viele Meta-Dokumente in der Collection sind
    const totalDocs = await countMetaDocs(ort)
    console.log('[doc-by-slug] Anzahl Meta-Dokumente in Collection:', totalDocs)
    
    // Versuche zuerst mit dot-notation (wenn docMetaJson als Objekt gespeichert ist)
    let doc = await findMetaDocBySlug(ort, slug)
    
    console.log('[doc-by-slug] Query mit dot-notation Ergebnis:', {
      found: !!doc,
      fileId: doc?.fileId,
    })
    
    // Falls nicht gefunden, versuche mit String-Suche (wenn docMetaJson als String gespeichert ist)
    if (!doc) {
      console.log('[doc-by-slug] Dokument nicht mit dot-notation gefunden, versuche String-Suche...')
      // Lade alle Meta-Dokumente und suche manuell
      const allDocs = await listMetaDocsForSlugScan(ort, 1000)
      
      console.log('[doc-by-slug] Lade Dokumente für String-Suche:', {
        count: allDocs.length,
        firstDocFileId: allDocs[0]?.fileId,
        firstDocMetaJsonType: typeof allDocs[0]?.docMetaJson,
      })
      
      for (const d of allDocs) {
        let docMetaJson: Record<string, unknown> | undefined
        if (typeof d.docMetaJson === 'string') {
          try {
            docMetaJson = JSON.parse(d.docMetaJson) as Record<string, unknown>
          } catch (parseError) {
            console.warn('[doc-by-slug] Fehler beim Parsen von docMetaJson:', parseError)
            continue
          }
        } else if (d.docMetaJson && typeof d.docMetaJson === 'object') {
          docMetaJson = d.docMetaJson as Record<string, unknown>
        }
        
        const docSlug = docMetaJson?.slug
        console.log('[doc-by-slug] Prüfe Dokument:', {
          fileId: d.fileId,
          hasDocMetaJson: !!docMetaJson,
          docSlug,
          matches: docSlug === slug,
        })
        
        if (docMetaJson && typeof docMetaJson.slug === 'string' && docMetaJson.slug === slug) {
          doc = d
          console.log('[doc-by-slug] ✅ Dokument gefunden mit String-Suche:', { fileId: d.fileId })
          break
        }
      }
    } else {
      console.log('[doc-by-slug] ✅ Dokument gefunden mit dot-notation:', { fileId: doc.fileId })
    }

    if (!doc) {
      console.log('[doc-by-slug] ⚠️ Dokument nicht gefunden für slug:', slug)
      return NextResponse.json({ error: 'Dokument nicht gefunden' }, { status: 404 })
    }

    const docMetaJson = (doc.docMetaJson && typeof doc.docMetaJson === 'object')
      ? doc.docMetaJson as Record<string, unknown>
      : {}

    // Doc-Publication: Drafts werden bei nicht-Owner-Sichten als 404 ausgeliefert.
    // Sonst koennten anonyme via Slug-Direktlink ein nicht-publiziertes Dokument
    // oeffnen (z.B. nach versehentlich geteiltem Link).
    // E16/F3: interne Dateien ebenso (`publicationStatusAus` kennt beide Regeln).
    const darfMitgestalten = await canSeeDrafts(libraryId, userEmail || null)
    if (publicationStatusAus(docMetaJson) === 'draft' && !darfMitgestalten) {
      return NextResponse.json({ error: 'Dokument nicht gefunden' }, { status: 404 })
    }
    // Wie `doc-meta`: Personen nur fuer Mitgestaltende, das Moderations-Geheimnis
    // einer oeffentlichen Library nur fuer Owner und Moderation (Welle Z1).
    const sicht = darfMitgestalten ? { ...docMetaJson } : ohnePersonen(docMetaJson)
    if (ctx.library.config?.publicPublishing?.isPublic && !(userEmail && (await isModeratorOrOwner(libraryId, userEmail)))) {
      delete sicht.testimonialWriteKey
    }

    // Tuerschild (25.12.2026): wie `doc-meta`. Einen Wir-Raum laedt der Kontext nur mit Lesezugang.
    const fremdeFassung = ctx.library.config?.publicPublishing?.isPublic ? seiteFuerFremde(docMetaJson, false, String(doc.fileId)) : null
    const eingeladen = !fremdeFassung || Boolean(userEmail && (await canReadLibrary(libraryId, userEmail)))

    return NextResponse.json({
      fileId: doc.fileId,
      fileName: typeof doc.fileName === 'string' ? doc.fileName : undefined,
      docMetaJson: eingeladen || !fremdeFassung ? sicht : ohnePersonen(fremdeFassung),
    })
  } catch (error) {
    console.error('[doc-by-slug] ERROR:', error)
    const msg = error instanceof Error ? error.message : 'Unbekannter Fehler'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

