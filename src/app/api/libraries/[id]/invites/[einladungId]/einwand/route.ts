/**
 * @fileoverview Einwand gegen eine Einladung. GET zeigt nur, worum es geht; der
 * Link in der Mail loest nichts aus. POST `{ grund }` haelt den Einwand fest.
 * Nur wer angemeldet ist, informiert wurde und noch zum Kreis gehoert.
 *
 * @module api
 */

import { NextRequest } from 'next/server'
import { aeussereEinwand, einwandAnsicht } from '@/lib/library-access/einladung/einwand'
import { mitAnmeldung } from '@/lib/library-access/einladung/route-hilfe'

type Kontext = { params: Promise<{ id: string; einladungId: string }> }

export async function GET(_request: NextRequest, { params }: Kontext) {
  const { id: libraryId, einladungId } = await params
  return mitAnmeldung('Die Einladung laden', (person) => einwandAnsicht(libraryId, einladungId, person.email))
}

export async function POST(request: NextRequest, { params }: Kontext) {
  const { id: libraryId, einladungId } = await params
  return mitAnmeldung('Das Äußern des Einwands', async (person) => {
    const body = (await request.json().catch(() => null)) as { grund?: unknown } | null
    return aeussereEinwand({ libraryId, einladungId, person, grund: body?.grund })
  })
}
