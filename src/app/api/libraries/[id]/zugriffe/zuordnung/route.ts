/**
 * @fileoverview „Wer ist das?“: ein Konto im Speicher von Hand einer Person der
 * Library zuordnen oder „Niemand von hier“ sagen. Nur Owner und Co-Creators
 * (sonst 403, Fremde 404). Nur Anzeige, vergibt kein Recht.
 *
 * @module api
 */

import { NextRequest } from 'next/server'
import { EinladungFehler } from '@/lib/library-access/einladung/fehler'
import { mitAnmeldung } from '@/lib/library-access/einladung/route-hilfe'
import { ordneVonHandZu } from '@/lib/library-access/zugriffe'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: libraryId } = await params
  return mitAnmeldung('Das Zuordnen', async (person) => {
    const body: unknown = await request.json().catch(() => { throw new EinladungFehler('Bitte wähle aus, wer das ist.', 400) })
    return ordneVonHandZu(libraryId, person.email, body)
  })
}
