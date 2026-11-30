/**
 * @fileoverview Admin-Sicht „Kosten einer Library", Teil Erstellen (Welle K7).
 *
 * @description
 * GET liefert den Namen der Library und die Erschliessung je Schritt
 * (Menge, Kosten in USD und — mit gesetztem Kurs — in Euro), dazu
 * `abgeschnitten`. 404, wenn es die Library auf der Plattform nicht gibt.
 * Nur fuer E-Mails aus `KS_ADMIN_EMAIL`.
 *
 * @route GET /api/admin/kosten/[libraryId]
 */

import { NextResponse } from 'next/server'
import { fehlerAntwort } from '@/lib/admin/fehler-antwort'
import { ladeKostenLibrary } from '@/lib/admin/kosten-laden'
import { pruefeKsAdmin } from '@/lib/admin/require-ks-admin'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ libraryId: string }> },
): Promise<NextResponse> {
  try {
    const admin = await pruefeKsAdmin()
    if (!admin.ok) return admin.antwort
    const { libraryId } = await params
    const kosten = await ladeKostenLibrary(libraryId)
    if (!kosten) return NextResponse.json({ error: 'Library nicht gefunden' }, { status: 404 })
    return NextResponse.json(kosten)
  } catch (error) {
    return fehlerAntwort('admin-kosten', 'Kosten einer Library laden', error)
  }
}
