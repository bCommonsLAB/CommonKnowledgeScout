import { NextRequest, NextResponse } from 'next/server'
import { ohnePersonen } from '@/lib/urheberschaft/besucher-sicht'
import { publicationStatusAus } from '@/lib/repositories/chunk-publication-status'
import { auth, currentUser } from '@/lib/auth/server'
import { loadLibraryChatContext } from '@/lib/chat/loader'
import { getByFileIds } from '@/lib/repositories/vector-repo'
import { canReadLibrary, isModeratorOrOwner } from '@/lib/repositories/library-members-repo'
import { canSeeDrafts } from '@/lib/chat/publication-filter'
import { explorerGate } from '@ks/module-explorer'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import { ladeLinkWebsiteKontext } from '@/lib/chat/link-website-kontext'
import { getRequestHost } from '@ks/shell'
import { istWebsiteSeite } from '@/lib/website/link-sicht'
import { seiteFuerFremde } from '@/lib/website/besucher-seite'

/**
 * GET /api/chat/[libraryId]/doc-meta
 * Lädt Dokument-Metadaten aus MongoDB 
 * 
 * Query-Parameter:
 * - fileId: Die ID der Datei (erforderlich)
 * - ansicht=fremde: Vorschau — Antwort wie fuer eine Person ohne Lesezugang
 * 
 * Response:
 * {
 *   exists: boolean
 *   fileId?: string
 *   fileName?: string
 *   docMetaJson?: Record<string, unknown>  // Komplettes docMetaJson-Objekt
 *   chunkCount?: number
 *   chaptersCount?: number
 *   upsertedAt?: string
 *   // Top-Level Felder für Facetten
 *   event?: string
 *   track?: string
 *   speakers_url?: string[]
 *   speakers_image_url?: string[]
 *   tags?: string[]
 *   topics?: string[]
 *   year?: number | string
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
    let ctx = await loadLibraryChatContext(userEmail || '', libraryId)
    // BR8: Link-Sicht eines Wir-Raums — nur Website-Seiten (Pruefung unten).
    let nurWebsite = false
    if (!ctx) {
      ctx = await ladeLinkWebsiteKontext(libraryId, getRequestHost(request))
      nurWebsite = ctx !== null
    }
    if (!ctx) return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })

    // Zugriff: wenn nicht public, Auth erforderlich (Ausnahme: Link-Sicht)
    if (!ctx.library.config?.publicPublishing?.isPublic && !userId && !nurWebsite) {
      return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    }

    const url = new URL(request.url)
    const fileId = url.searchParams.get('fileId')
    if (!fileId) {
      return NextResponse.json({ error: 'fileId erforderlich' }, { status: 400 })
    }

    const ansicht = url.searchParams.get('ansicht')
    if (ansicht !== null && ansicht !== 'fremde') {
      return NextResponse.json({ error: `Unbekannte ansicht "${ansicht}" (erlaubt: fremde)` }, { status: 400 })
    }
    const alsFremde = ansicht === 'fremde'

    // Verwende Collection-Name aus Config (deterministisch, keine Owner-Email-Ermittlung mehr)
    const ort = indexOrtFuer(ctx.library)

    // Dokument aus MongoDB laden
    const map = await getByFileIds(ort, [fileId])
    const docMeta = map.get(fileId)

    if (!docMeta) {
      return NextResponse.json({ exists: false })
    }

    // Response zusammenstellen (alle Daten direkt aus MongoDB)
    // Security: Bei öffentlichen Libraries dürfen bestimmte Felder nicht an anonyme/gewöhnliche Viewer geleakt werden.
    // Beispiel: `testimonialWriteKey` ermöglicht (anonyme) Uploads. Dieses Feld ist für Moderatoren/Owner gedacht.
    const docMetaJsonRaw = (docMeta.docMetaJson && typeof docMeta.docMetaJson === 'object')
      ? docMeta.docMetaJson as Record<string, unknown>
      : undefined

    // BR8: Ueber den Link nur Website-Seiten; jedes andere Dokument gilt als nicht vorhanden.
    if (nurWebsite && !istWebsiteSeite(docMetaJsonRaw)) {
      return NextResponse.json({ exists: false })
    }

    // Wenn Library nicht public ist, ist diese Route ohnehin auth-protected (siehe oben).
    // Für public: nur Owner/Moderator dürfen Secrets sehen (Event-Moderation, QR-Code).
    const angemeldet = Boolean(userId && userEmail)
    const isOwnerOrMod = angemeldet ? await isModeratorOrOwner(libraryId, userEmail) : false
    // BR8: Ueber den Link (Fremde) nie — die Library ist dann zwar nicht oeffentlich, aber nicht geschuetzt.
    const canSeeSecrets = (!ctx.library.config?.publicPublishing?.isPublic && !nurWebsite) || isOwnerOrMod
    // Entwuerfe sehen, wer mitgestaltet (Owner, Co-Creators) — dieselbe Regel
    // wie alle Lese-Endpunkte (`canSeeDrafts`, Sicherheitswelle 20.12.2026).
    const darfEntwuerfe = angemeldet ? await canSeeDrafts(libraryId, userEmail) : false

    // Doc-Publication: Drafts werden bei nicht-Owner-Sichten als „nicht vorhanden“
    // ausgeliefert. So fuehren auch Direkt-Links auf Drafts zu einer 200-mit-`exists:false`
    // Antwort statt versehentlich Inhalte zu leaken.
    // E16/F3: interne Dateien ebenso (`publicationStatusAus` kennt beide Regeln).
    if (publicationStatusAus(docMetaJsonRaw) === 'draft' && !darfEntwuerfe) {
      return NextResponse.json({ exists: false })
    }

    // Tuerschild (25.12.2026): Geschuetzte Abschnitte einer Website-Seite verlassen den Server nur
    // mit Lesezugang. Einen Wir-Raum laedt `loadLibraryChatContext` schon nur mit Lesezugang.
    const wirRaum = !ctx.library.config?.publicPublishing?.isPublic
    const fremdeFassung = docMetaJsonRaw ? seiteFuerFremde(docMetaJsonRaw, wirRaum, fileId) : null
    const eingeladen = !fremdeFassung || (!alsFremde && !nurWebsite && (wirRaum || (angemeldet && await canReadLibrary(libraryId, userEmail))))

    const docMetaJson = (() => {
      if (!eingeladen && fremdeFassung) return ohnePersonen(fremdeFassung)
      if (!docMetaJsonRaw) return undefined
      // Avoid mutating cached objects from Mongo driver
      // Welle Z1: Personen (E-Mail-Adressen) sieht nur, wer mitgestaltet.
      const cloned: Record<string, unknown> = darfEntwuerfe && !alsFremde ? { ...docMetaJsonRaw } : ohnePersonen(docMetaJsonRaw)
      if (!canSeeSecrets || alsFremde) {
        delete cloned.testimonialWriteKey
      }
      return cloned
    })()

    const response = {
      exists: true,
      fileId: typeof docMeta.fileId === 'string' ? docMeta.fileId : undefined,
      fileName: typeof docMeta.fileName === 'string' ? docMeta.fileName : undefined,
      // Komplettes docMetaJson-Objekt
      docMetaJson,
      // Top-Level chapters Feld (falls vorhanden)
      chapters: eingeladen && Array.isArray(docMeta.chapters) ? docMeta.chapters : undefined,
      // Technische Felder
      chunkCount: typeof docMeta.chunkCount === 'number' ? docMeta.chunkCount : undefined,
      chaptersCount: typeof docMeta.chaptersCount === 'number' ? docMeta.chaptersCount : undefined,
      upsertedAt: typeof docMeta.upsertedAt === 'string' ? docMeta.upsertedAt : undefined,
      // Top-Level Felder (für Facetten-Kompatibilität)
      event: typeof docMeta.event === 'string' ? docMeta.event : undefined,
      track: typeof docMeta.track === 'string' ? docMeta.track : undefined,
      speakers: Array.isArray(docMeta.speakers) ? docMeta.speakers as string[] : undefined,
      speakers_url: Array.isArray(docMeta.speakers_url) ? docMeta.speakers_url as string[] : undefined,
      speakers_image_url: Array.isArray(docMeta.speakers_image_url) ? docMeta.speakers_image_url as string[] : undefined,
      tags: Array.isArray(docMeta.tags) ? docMeta.tags as string[] : undefined,
      topics: Array.isArray(docMeta.topics) ? docMeta.topics as string[] : undefined,
      year: docMeta.year,
    }

    return NextResponse.json(response)
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Unbekannter Fehler'
    console.error('[doc-meta] ERROR', msg)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

