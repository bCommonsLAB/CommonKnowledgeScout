/**
 * @fileoverview API: /api/library/[libraryId]/in-library-kopieren (Welle BR7)
 *
 * Aktion „In eine andere Library kopieren …“ im Archiv: eine Quelle samt
 * Aufbereitung als KOPIE in eine Library geben, in der die Person mitredet
 * (Owner-Entscheid 21.12.2026). Derselbe Weg wie `familie_uebergeben` der
 * Bruecke (`uebergibFamilieAlsPerson`, ADR 0007), fest mit `herkunft: behalten`.
 *
 * - GET: die moeglichen Ziele (`ziele`) — Libraries mit Stufe mitgestalten.
 *   403, wenn die Person in DIESER Library nicht mitgestalten darf.
 * - POST `{ sourceId, nachLibraryId, nachOrdnerPfad, vorschau, aufnehmen, sprache? }`:
 *   `aufnehmen: true` (mit `sprache`) nimmt genau die neue Kopie gleich in
 *   Galerie und Suche der Ziel-Library auf (P3, Owner-Entscheid 22.12.2026).
 *   `nachOrdnerPfad` "" = oberste Ebene der Ziel-Library (ausdruecklich).
 *   `vorschau: true` liefert nur den Plan. Rechte wie die Bruecke
 *   (`pruefeUebergabeRechte`): 403 mit Klartext. Protokoll in beiden
 *   Libraries mit `kanal: 'app'`.
 */
import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { getPreferredUserEmail } from '@/lib/auth/user-email'
import { FileLogger } from '@/lib/debug/logger'
import { libraryMitStufe } from '@/lib/mcp/werkzeug-rechte-pruefen'
import { uebergibFamilieAlsPerson } from '@/lib/uebergabe/familie-uebergeben-service'
import { pruefeUebergabeRechte } from '@/lib/uebergabe/uebergabe-rechte'
import { zieleFuerKopie } from '@/lib/uebergabe/uebergabe-ziele'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const BEGRUENDUNG_APP = 'Aktion „In eine andere Library kopieren …“ im Archiv'
const fehler = (error: string, status: number) => NextResponse.json({ error }, { status })
const text = (e: unknown) => (e instanceof Error ? e.message : String(e))

async function angemeldet(): Promise<string | NextResponse> {
  const { userId } = await auth()
  if (!userId) return fehler('Nicht authentifiziert', 401)
  const userEmail = getPreferredUserEmail(await currentUser())
  return userEmail ? userEmail : fehler('Benutzer-E-Mail nicht verfügbar', 403)
}

export async function GET(_request: NextRequest, context: { params: Promise<{ libraryId: string }> }) {
  const { libraryId } = await context.params
  const userEmail = await angemeldet()
  if (typeof userEmail !== 'string') return userEmail
  try {
    await libraryMitStufe('mitgestalten', userEmail, libraryId, 'In eine andere Library kopieren')
  } catch (e) {
    return fehler(text(e), 403)
  }
  try {
    return NextResponse.json({ ziele: await zieleFuerKopie(userEmail, libraryId) })
  } catch (e) {
    FileLogger.error('in-library-kopieren', 'Ziele nicht lesbar', { libraryId, error: text(e) })
    return fehler(text(e), 500)
  }
}

interface KopierBody {
  sourceId: string
  nachLibraryId: string
  nachOrdnerPfad: string
  vorschau: boolean
  aufnehmen: boolean
  sprache?: string
}

function liesBody(roh: unknown): KopierBody | string {
  if (roh === null || typeof roh !== 'object') return 'Body fehlt'
  const b = roh as Record<string, unknown>
  if (typeof b.sourceId !== 'string' || b.sourceId.trim() === '') return 'sourceId ist Pflicht'
  if (typeof b.nachLibraryId !== 'string' || b.nachLibraryId.trim() === '') return 'nachLibraryId ist Pflicht'
  if (typeof b.nachOrdnerPfad !== 'string') return 'nachOrdnerPfad ist Pflicht ("" = oberste Ebene der Ziel-Library)'
  if (typeof b.vorschau !== 'boolean') return 'vorschau muss true oder false sein'
  if (typeof b.aufnehmen !== 'boolean') return 'aufnehmen muss true oder false sein'
  if (b.sprache !== undefined && (typeof b.sprache !== 'string' || b.sprache.trim() === '')) return 'sprache muss ein Sprachcode sein (z. B. "de")'
  if (b.aufnehmen && b.sprache === undefined) return 'aufnehmen braucht sprache (Sprache der Transformation)'
  return {
    sourceId: b.sourceId.trim(), nachLibraryId: b.nachLibraryId.trim(), nachOrdnerPfad: b.nachOrdnerPfad.trim(), vorschau: b.vorschau,
    aufnehmen: b.aufnehmen, ...(typeof b.sprache === 'string' ? { sprache: b.sprache.trim() } : {}),
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ libraryId: string }> }) {
  const { libraryId } = await context.params
  const userEmail = await angemeldet()
  if (typeof userEmail !== 'string') return userEmail
  const body = liesBody(await request.json().catch(() => null))
  if (typeof body === 'string') return fehler(body, 400)
  try {
    await pruefeUebergabeRechte({ userEmail, vonLibraryId: libraryId, nachLibraryId: body.nachLibraryId, herkunft: 'behalten' })
  } catch (e) {
    return fehler(text(e), 403)
  }
  try {
    const ergebnis = await uebergibFamilieAlsPerson({
      userEmail, kanal: 'app', begruendung: BEGRUENDUNG_APP, herkunft: 'behalten', vorschau: body.vorschau,
      aufnehmen: body.aufnehmen, ...(body.sprache !== undefined ? { sprache: body.sprache } : {}),
      vonLibraryId: libraryId, sourceId: body.sourceId, nachLibraryId: body.nachLibraryId,
      ...(body.nachOrdnerPfad === '' ? { nachOrdnerId: 'root' } : { nachOrdnerPfad: body.nachOrdnerPfad }),
    })
    return NextResponse.json(ergebnis)
  } catch (e) {
    // Vorbedingungen (Name am Ziel belegt, Twin-Ordner, zu gross …) kommen als Klartext zurueck.
    FileLogger.error('in-library-kopieren', 'Kopieren gescheitert', { libraryId, nachLibraryId: body.nachLibraryId, error: text(e) })
    return fehler(text(e), 422)
  }
}
