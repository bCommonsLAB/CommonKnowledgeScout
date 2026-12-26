/**
 * @fileoverview POST: Datei oder Ordner aus dem Archiv loeschen, samt Twin,
 * Index-Eintrag und Medien (`src/lib/quelle-loeschen/`). Aufrufer: Dateiliste.
 * `mitloeschen` nennt die weiteren Spuren, die mit weg sollen; ohne Angabe
 * bleiben sie stehen und die Antwort nennt sie.
 *
 * Entfernen ist Mitgestalten: Owner und Co-Creators, wie `loeschen` der Bruecke.
 */
import { NextRequest, NextResponse } from 'next/server'
import { loescheQuelle } from '@/lib/quelle-loeschen/quelle-loeschen'
import { istKennung, mitQuellenZugang } from '@/lib/quelle-loeschen/route-zugang'
import { leseMitloeschen } from '@/lib/quelle-loeschen/spuren-arten'

export const maxDuration = 300

export async function POST(request: NextRequest, { params }: { params: Promise<{ libraryId: string }> }): Promise<NextResponse> {
  const { libraryId } = await params
  const body = (await request.json().catch(() => null)) as { itemId?: unknown; mitloeschen?: unknown } | null
  return mitQuellenZugang(
    libraryId, 'Löschen',
    () => (istKennung(body?.itemId) ? { itemId: body.itemId, mitloeschen: leseMitloeschen(body.mitloeschen) } : null),
    async (zugang, eingabe) => ({ ok: true, ergebnis: await loescheQuelle({ ...zugang, ...eingabe }) }),
  )
}
