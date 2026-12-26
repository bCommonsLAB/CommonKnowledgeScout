/**
 * @fileoverview Reste geloeschter Dateien (`src/lib/quelle-loeschen/reste.ts`).
 * GET: die Liste. POST `{ sourceId, vorschau: true }`: was es dazu noch gibt.
 * POST `{ sourceId, mitloeschen? }`: diesen einen Rest endgueltig loeschen.
 * Beide POST-Wege pruefen neu, dass die Datei im Speicher wirklich fehlt.
 *
 * Owner und Co-Creators. Nie im Stapel.
 */
import { NextRequest, NextResponse } from 'next/server'
import { findeReste } from '@/lib/quelle-loeschen/reste'
import { istKennung, mitQuellenZugang } from '@/lib/quelle-loeschen/route-zugang'
import { leseMitloeschen } from '@/lib/quelle-loeschen/spuren-arten'
import { loescheVerwaistenTwin } from '@/lib/quelle-loeschen/verwaister-twin'
import { vorschauZuQuellen } from '@/lib/quelle-loeschen/vorschau'

// Die Liste liest den ganzen Speicher, wie der Scan der Agentensicht.
export const maxDuration = 600

type Ctx = { params: Promise<{ libraryId: string }> }

export async function GET(_request: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const { libraryId } = await params
  return mitQuellenZugang(libraryId, 'Reste gelöschter Dateien', () => true, findeReste)
}

export async function POST(request: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const { libraryId } = await params
  const body = (await request.json().catch(() => null)) as { sourceId?: unknown; vorschau?: unknown; mitloeschen?: unknown } | null
  return mitQuellenZugang(
    libraryId, 'Löschen',
    () => (istKennung(body?.sourceId) && [undefined, true].includes(body.vorschau as undefined | true)
      ? { sourceId: body.sourceId, nurVorschau: body.vorschau === true, mitloeschen: leseMitloeschen(body.mitloeschen) } : null),
    async (zugang, eingabe) => {
      const ergebnis = await loescheVerwaistenTwin({ ...zugang, ...eingabe })
      if (!ergebnis.vorschau) return { ok: true, ergebnis }
      return { vorschau: await vorschauZuQuellen({ ...zugang, sourceIds: [eingabe.sourceId], namen: ergebnis.sourceName ? [ergebnis.sourceName] : [] }) }
    },
  )
}
