/**
 * @fileoverview Reiter „Korrektur" am Audio-Transkript (P3b): Zustand und Schreiben.
 *
 * @description
 * GET  ?sourceId=…  → Zustand: `updatedAt` (Riegel), `speakers`, `speakerNames`,
 *                     Revisions-Felder, Transformationen, Absaetze und die
 *                     Satz-Segmente des letzten Laufs (`segmente`, null = keine
 *                     gespeichert).
 * POST { sourceId, ersetzungen?, sprecher?, sprecherWechsel?, begruendung, ifUpdatedAt, nurVorschau? }
 *      → wendet die Korrektur an (alles oder nichts) und schreibt synchron
 *        nach MongoDB; der Spiegel im Storage folgt gebuendelt kurz nach der
 *        letzten Aenderung (`spiegel-nachziehen.ts`), wenn die Library
 *        `persistToFilesystem` fuehrt. 409 bei veraltetem `ifUpdatedAt`,
 *        422 bei nicht gefundenen oder mehrdeutigen Stellen — nie still.
 *
 * Die Bruecke (`transkript_korrigieren`) geht denselben Kern, behaelt aber
 * Spiegel-Riegel und `ifVersion`; hier gilt der MongoDB-Stand.
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { FileLogger } from '@/lib/debug/logger'
import { ErsetzungNichtEindeutigError, ErsetzungNichtGefundenError, type Ersetzung } from '@/lib/mcp/transkript-korrektur'
import { LibraryService } from '@/lib/services/library-service'
import { abhaengigeSammeldateien } from '@/lib/shadow-twin/sammeldatei-abhaengigkeit'
import { getShadowTwinConfig } from '@/lib/shadow-twin/shadow-twin-config'
import { planeSpiegelExport } from '@/lib/transkript-korrektur/spiegel-nachziehen'
import { getTranscriptSegments } from '@/lib/repositories/transcript-segments-repo'
import { sprecherwechselErsetzungen, sprecherwechselLesen, zieheSegmenteNach } from '@/lib/transkript-verlaesslichkeit/segmente-nachziehen'
import { wendeKorrekturAn, type SprecherZuordnung } from '@/lib/transkript-korrektur/anwenden'
import { ladeTranskript, transkriptZustand } from '@/lib/transkript-korrektur/laden'
import { schreibeTranskriptKorrektur } from '@/lib/transkript-korrektur/schreiben'
import { mitgestaltenRechtAntwort } from '@/lib/library-access/mitgestalten-recht'

interface ApplyBody {
  sourceId?: unknown
  ersetzungen?: unknown
  sprecher?: unknown
  begruendung?: unknown
  ifUpdatedAt?: unknown
  nurVorschau?: unknown
  /** Korrektur-Assistent: „ab Satz n spricht X" — neuer Absatz mit Praefix im Transkript. */
  sprecherWechsel?: unknown
}

async function anmelden(): Promise<{ userEmail: string } | NextResponse> {
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
  const user = await currentUser()
  const userEmail = user?.emailAddresses?.[0]?.emailAddress || ''
  if (!userEmail) return NextResponse.json({ error: 'User-Email unbekannt' }, { status: 400 })
  return { userEmail }
}

function ersetzungenLesen(value: unknown): Ersetzung[] | string {
  if (value === undefined) return []
  if (!Array.isArray(value)) return 'ersetzungen muss eine Liste sein'
  const out: Ersetzung[] = []
  for (const [i, e] of value.entries()) {
    const o = e && typeof e === 'object' ? (e as Record<string, unknown>) : null
    if (!o || typeof o['alt'] !== 'string' || typeof o['neu'] !== 'string') return `ersetzungen[${i}]: alt und neu muessen Strings sein`
    if (o['alle'] !== undefined && typeof o['alle'] !== 'boolean') return `ersetzungen[${i}]: alle muss ein Boolean sein`
    out.push({ alt: o['alt'], neu: o['neu'], ...(o['alle'] === true ? { alle: true } : {}) })
  }
  return out
}

function sprecherLesen(value: unknown): SprecherZuordnung[] | string {
  if (value === undefined) return []
  if (!Array.isArray(value)) return 'sprecher muss eine Liste sein'
  const out: SprecherZuordnung[] = []
  for (const [i, e] of value.entries()) {
    const o = e && typeof e === 'object' ? (e as Record<string, unknown>) : null
    if (!o || typeof o['label'] !== 'string' || typeof o['name'] !== 'string') return `sprecher[${i}]: label und name muessen Strings sein`
    out.push({ label: o['label'], name: o['name'] })
  }
  return out
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ libraryId: string }> },
): Promise<NextResponse> {
  try {
    const anmeldung = await anmelden()
    if (anmeldung instanceof NextResponse) return anmeldung
    const { libraryId } = await params
    const sourceId = new URL(request.url).searchParams.get('sourceId') || ''
    if (!sourceId) return NextResponse.json({ error: 'sourceId erforderlich' }, { status: 400 })

    const library = await LibraryService.getInstance().getLibrary(anmeldung.userEmail, libraryId)
    if (!library) return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })

    const stand = await ladeTranskript({ libraryId, sourceId })
    if (!stand) return NextResponse.json({ error: 'Kein Transkript fuer diese Quelle', code: 'kein_transkript' }, { status: 404 })
    // Welle E: Sammeldateien mit dieser Quelle, damit der Reiter nach der Korrektur sagt, was sonst noch ueberholt ist.
    const zustand = transkriptZustand(stand)
    const abhaengige = await abhaengigeSammeldateien({ libraryId, sourceId, revisedAt: zustand.revisedAt })
    // Verlaesslichkeit: Segmente des letzten Transkriptions-Laufs (eigene Collection).
    const segmente = await getTranscriptSegments({ libraryId, sourceId })
    return NextResponse.json({ ...zustand, abhaengigeSammeldateien: abhaengige, segmente }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    FileLogger.error('transcript-correction', 'GET fehlgeschlagen', { error: error instanceof Error ? error.message : String(error) })
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Interner Fehler' }, { status: 500 })
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ libraryId: string }> },
): Promise<NextResponse> {
  try {
    // Dauer je Schritt (ms seit Start) — kommt als `zeiten` in Antwort und Log, damit Traegheit messbar ist.
    const t0 = Date.now()
    const zeiten: Record<string, number> = {}
    const lap = (name: string) => { zeiten[name] = Date.now() - t0 }
    const anmeldung = await anmelden()
    if (anmeldung instanceof NextResponse) return anmeldung
    const { userEmail } = anmeldung
    lap('auth')
    const { libraryId } = await params
    const verweigert = await mitgestaltenRechtAntwort(userEmail, libraryId, 'Transkripte korrigieren')
    if (verweigert) return verweigert
    const body = (await request.json().catch(() => null)) as ApplyBody | null
    const sourceId = typeof body?.sourceId === 'string' ? body.sourceId : ''
    if (!sourceId) return NextResponse.json({ error: 'sourceId erforderlich' }, { status: 400 })
    const ersetzungen = ersetzungenLesen(body?.ersetzungen)
    if (typeof ersetzungen === 'string') return NextResponse.json({ error: ersetzungen }, { status: 400 })
    const sprecher = sprecherLesen(body?.sprecher)
    if (typeof sprecher === 'string') return NextResponse.json({ error: sprecher }, { status: 400 })
    const wechsel = sprecherwechselLesen(body?.sprecherWechsel)
    if (typeof wechsel === 'string') return NextResponse.json({ error: wechsel }, { status: 400 })
    const nurVorschau = body?.nurVorschau === true
    const begruendung = typeof body?.begruendung === 'string' ? body.begruendung.trim() : ''
    // Die Vorschau schreibt nichts — sie braucht keine Begruendung; der Stempel ist dann nur Platzhalter.
    if (!begruendung && !nurVorschau) return NextResponse.json({ error: 'begruendung erforderlich' }, { status: 400 })
    const ifUpdatedAt = typeof body?.ifUpdatedAt === 'string' ? body.ifUpdatedAt : ''
    if (!ifUpdatedAt) return NextResponse.json({ error: 'ifUpdatedAt erforderlich (Stand aus GET)' }, { status: 400 })

    const library = await LibraryService.getInstance().getLibrary(userEmail, libraryId)
    if (!library) return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
    lap('library')

    const stand = await ladeTranskript({ libraryId, sourceId })
    lap('transkript')
    if (!stand) return NextResponse.json({ error: 'Kein Transkript fuer diese Quelle', code: 'kein_transkript' }, { status: 404 })
    if (stand.record.updatedAt !== ifUpdatedAt) {
      return NextResponse.json(
        { error: 'Das Transkript wurde inzwischen geaendert — bitte neu laden', code: 'konflikt', aktuelleVersion: stand.record.updatedAt },
        { status: 409 },
      )
    }

    const revision = { revised_by: userEmail, revised_at: new Date().toISOString(), revision_note: begruendung || '(Vorschau)' }
    let anwendung
    try {
      // Sprecherwechsel werden zu Ersetzungen „Satz → Absatz + Praefix + Satz" (alles oder nichts mit dem Rest).
      const wechselErsetzungen = await sprecherwechselErsetzungen(libraryId, sourceId, wechsel, stand.body)
      anwendung = wendeKorrekturAn({ markdown: stand.record.markdown, ersetzungen: [...ersetzungen, ...wechselErsetzungen], sprecher, revision })
    } catch (error) {
      if (error instanceof ErsetzungNichtGefundenError || error instanceof ErsetzungNichtEindeutigError) {
        return NextResponse.json({ error: error.message, code: error.code }, { status: 422 })
      }
      return NextResponse.json({ error: error instanceof Error ? error.message : String(error), code: 'ungueltig' }, { status: 422 })
    }
    const zustandVorher = transkriptZustand(stand)
    const basis = {
      belege: anwendung.belege,
      speakerNames: anwendung.speakerNames,
      revision,
      transformationen: zustandVorher.transformationen,
      // Welle E: Sammeldateien, die diese Quelle enthalten — nach dem Schreiben ueberholt.
      abhaengigeSammeldateien: await abhaengigeSammeldateien({ libraryId, sourceId, revisedAt: revision.revised_at }),
    }
    lap('anwenden_und_sammeldateien')
    if (nurVorschau) return NextResponse.json({ ...basis, geschrieben: false, updatedAt: stand.record.updatedAt, zeiten })

    // Synchron nur MongoDB (fuehrende Fassung). Der Spiegel im Storage folgt gebuendelt
    // nach der letzten Aenderung (`planeSpiegelExport`) — jeder Satz einzeln per WebDAV
    // war der traege Teil des Speicherns (Owner-Befund 10.10.2026).
    await schreibeTranskriptKorrektur({
      library, userEmail, doc: stand.doc, markdownNeu: anwendung.markdownNeu, skipFilesystemMirror: true,
    })
    lap('schreiben_mongo')
    if (getShadowTwinConfig(library).persistToFilesystem) planeSpiegelExport({ libraryId, userEmail, sourceId })
    // Neuer Riegel (updatedAt) und Nachziehen der Saetze laufen parallel — beides nur Mongo.
    const [danach, segmenteNachgezogen] = await Promise.all([
      ladeTranskript({ libraryId, sourceId }),
      // Text-Ersetzungen und Sprecher in die Saetze; die Wechsel-Ersetzungen NICHT (der Satztext bleibt ohne Praefix).
      zieheSegmenteNach(libraryId, sourceId, ersetzungen, wechsel),
    ])
    lap('nachziehen')
    FileLogger.info('transcript-correction', 'Korrektur geschrieben', {
      libraryId, sourceId, ersetzungen: anwendung.belege.length, sprecher: sprecher.length, sprecherWechsel: wechsel.length, userEmail, segmenteNachgezogen, zeiten,
    })
    return NextResponse.json({ ...basis, geschrieben: true, updatedAt: danach?.record.updatedAt ?? null, segmenteNachgezogen, zeiten })
  } catch (error) {
    FileLogger.error('transcript-correction', 'POST fehlgeschlagen', { error: error instanceof Error ? error.message : String(error) })
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Interner Fehler' }, { status: 500 })
  }
}
