/**
 * @fileoverview Einen eigenen Auftrag abbrechen oder neu einreihen (Welle H4).
 *
 * `POST /api/external/jobs/[jobId]/steuern` mit `{ libraryId, aktion }`,
 * `aktion` = `abbrechen` | `neu-einreihen`. Gilt fuer die Library, nicht nur
 * fuer die Auftrags-ID: Die Auftraege einer verbundenen Library liegen an der
 * Web-Instanz (`auftraegeDerLibrary`), und dort fuehrt sie ihr Worker aus.
 *
 * Recht: Mitgestalten (Besitzerin, Co-Creators; `isCoCreatorOrOwner`), dazu
 * nur eigene Auftraege dieser Library. Bei einer verbundenen Library prueft
 * die Web-Instanz das Recht bei jedem Aufruf noch einmal.
 */
import { NextRequest, NextResponse } from 'next/server'
import { currentUser, getAuth } from '@/lib/auth/server'
import { FileLogger } from '@/lib/debug/logger'
import { ExternalJobsWorker } from '@/lib/external-jobs-worker'
import { auftraegeDerLibrary, type SteuerErgebnis } from '@/lib/repositories/auftraege-der-library'
import { isCoCreatorOrOwner } from '@/lib/repositories/library-members-repo'
import { WebInstanzFehler } from '@/lib/verbindung/fern-lesen'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const AKTIONEN = new Set(['abbrechen', 'neu-einreihen'])

const STATUS_JE_FERNGRUND: Readonly<Record<WebInstanzFehler['grund'], number>> = {
  'nicht-verbunden': 409,
  abgelehnt: 401,
  'kein-zugriff': 403,
  'nicht-erreichbar': 503,
  fehler: 502,
}

function antwort(e: SteuerErgebnis, aktion: string): NextResponse {
  switch (e.ergebnis) {
    case 'erledigt':
      return NextResponse.json({ ok: true, status: e.status })
    case 'nicht-gefunden':
      return NextResponse.json({ error: 'Kein eigener Auftrag mit dieser Kennung in dieser Library.' }, { status: 404 })
    case 'unpassender-status':
      return NextResponse.json(
        { error: `Der Auftrag steht auf „${e.status ?? 'unbekannt'}“; ${aktion === 'abbrechen' ? 'abbrechen geht nur, solange er wartet oder läuft' : 'neu einreihen geht nur, wenn er gescheitert oder fertig ist'}.`, status: e.status },
        { status: 409 },
      )
    default: {
      const unbekannt: never = e.ergebnis
      throw new Error(`Unbekanntes Ergebnis: ${String(unbekannt)}`)
    }
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params
  const { userId } = getAuth(request)
  if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
  const user = await currentUser()
  const userEmail = user?.emailAddresses?.[0]?.emailAddress || ''
  if (!userEmail) return NextResponse.json({ error: 'Benutzer-E-Mail nicht verfügbar' }, { status: 403 })

  const body = (await request.json().catch(() => null)) as { libraryId?: unknown; aktion?: unknown } | null
  const libraryId = typeof body?.libraryId === 'string' ? body.libraryId.trim() : ''
  const aktion = typeof body?.aktion === 'string' ? body.aktion : ''
  if (!libraryId || !AKTIONEN.has(aktion)) {
    return NextResponse.json({ error: 'libraryId und aktion („abbrechen“ oder „neu-einreihen“) sind Pflicht.' }, { status: 400 })
  }

  try {
    if (!(await isCoCreatorOrOwner(libraryId, userEmail))) {
      return NextResponse.json({ error: 'Aufträge steuern dürfen Besitzerin und Co-Creators.' }, { status: 403 })
    }
    const auftraege = await auftraegeDerLibrary(libraryId)
    const ergebnis = aktion === 'abbrechen'
      ? await auftraege.abbrechen(userEmail, jobId, 'im Auftrags-Panel')
      : await auftraege.neuEinreihen(userEmail, jobId)
    if (aktion === 'neu-einreihen' && ergebnis.ergebnis === 'erledigt') {
      // Eigener Worker sofort; bei einer verbundenen Library hat ihn die Web-Instanz schon angestossen.
      void ExternalJobsWorker.tickNow().catch((err) => {
        FileLogger.warn('jobs-steuern', 'tickNow nach Neu-Einreihen fehlgeschlagen (Auftrag bleibt queued)', {
          jobId, error: err instanceof Error ? err.message : String(err),
        })
      })
    }
    return antwort(ergebnis, aktion)
  } catch (error) {
    if (error instanceof WebInstanzFehler) {
      return NextResponse.json({ error: error.message, grund: error.grund }, { status: STATUS_JE_FERNGRUND[error.grund] })
    }
    FileLogger.error('jobs-steuern', 'Auftrag steuern gescheitert', { jobId, libraryId, aktion, error: error instanceof Error ? error.message : String(error) })
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Unerwarteter Fehler' }, { status: 500 })
  }
}
