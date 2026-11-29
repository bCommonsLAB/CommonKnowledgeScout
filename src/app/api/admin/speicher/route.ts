/**
 * GET /api/admin/speicher
 *
 * Speicher der Datenbank je Library — nur fuer den Admin der Plattform
 * (`KS_ADMIN_EMAIL`). Liest die Verwaltungsdaten aller Sammlungen
 * (`$collStats`, keine Dokumente) und ordnet sie den Libraries zu; dazu die
 * gemeinsamen und die verwaisten Sammlungen. Die Aufschluesselung einer
 * Library (Embeddings, Quellen, Blob) liefert `/api/admin/speicher/[libraryId]`.
 */

import { NextResponse } from 'next/server'
import { pruefeKsAdmin } from '@/lib/admin/require-ks-admin'
import { leseLibraryKennungen, leseSammlungen } from '@/lib/speicher/sammlungen-lesen'
import { speicherZuordnen } from '@/lib/speicher/zuordnen'

export async function GET(): Promise<NextResponse> {
  const admin = await pruefeKsAdmin()
  if (!admin.ok) return admin.antwort
  try {
    const [{ sammlungen, fehler }, libraries] = await Promise.all([leseSammlungen(), leseLibraryKennungen()])
    return NextResponse.json({ stand: new Date().toISOString(), fehler, ...speicherZuordnen(sammlungen, libraries) })
  } catch (error) {
    console.error('[api/admin/speicher]', error)
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Interner Fehler' }, { status: 500 })
  }
}
