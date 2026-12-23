import { NextRequest, NextResponse } from 'next/server'
import { explorerGate } from '@ks/module-explorer'
import { istPasswortGeschuetzt } from '@/lib/besucher-passwort/besucher-zugang'
import { ZUGANG_SEKUNDEN, erzeugeZugang, passwortVerletzung, pruefePasswort, zugangsCookieName } from '@/lib/besucher-passwort/passwort-hash'
import { merkeFehlversuch, wartezeit } from '@/lib/besucher-passwort/versuche'
import { LibraryService } from '@/lib/services/library-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * POST /api/public/libraries/[slug]/zugang  { password }
 *
 * Besucher-Passwort einer oeffentlichen Library pruefen. Stimmt es, bekommt das
 * Geraet ein HttpOnly-Cookie fuer 30 Tage; alle Lese-Routen pruefen es selbst
 * (`besucherDarfLesen`). Fehlversuche werden gebremst.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const gated = explorerGate(request)
  if (gated) return gated

  try {
    const { slug } = await params
    const body = (await request.json().catch(() => ({}))) as { password?: unknown }

    const library = await LibraryService.getInstance().getPublicLibraryBySlug(slug)
    if (!library || library.config?.publicPublishing?.isPublic !== true) {
      return NextResponse.json({ error: 'Library nicht gefunden' }, { status: 404 })
    }
    if (!istPasswortGeschuetzt(library)) return NextResponse.json({ success: true })

    const absender =
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unbekannt'
    const sekunden = wartezeit(library.id, absender)
    if (sekunden > 0) {
      return NextResponse.json(
        { error: 'Zu viele Versuche', code: 'zu_viele_versuche' },
        { status: 429, headers: { 'Retry-After': String(sekunden) } },
      )
    }

    const hash = library.config.publicPublishing.passwordHash
    if (!hash) {
      console.error(`[zugang] Library ${library.id}: Passwortschutz an, aber kein Passwort hinterlegt`)
      return NextResponse.json({ error: 'Für diese Library ist kein Passwort hinterlegt', code: 'kein_passwort' }, { status: 409 })
    }

    const { password } = body
    if (typeof password !== 'string' || passwortVerletzung(password) !== null || !(await pruefePasswort(password, hash))) {
      merkeFehlversuch(library.id, absender)
      return NextResponse.json({ error: 'Das Passwort stimmt nicht', code: 'falsches_passwort' }, { status: 401 })
    }

    const antwort = NextResponse.json({ success: true })
    antwort.cookies.set(zugangsCookieName(library.id), erzeugeZugang(library.id, hash), {
      httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: ZUGANG_SEKUNDEN,
    })
    return antwort
  } catch (error) {
    console.error('[zugang] Fehler bei der Passwort-Pruefung:', error)
    return NextResponse.json({ error: 'Die Prüfung ist fehlgeschlagen' }, { status: 500 })
  }
}
