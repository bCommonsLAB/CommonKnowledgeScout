/**
 * @fileoverview DELETE: Einladung zurueckziehen bzw. Person entfernen. Owner
 * immer, Moderation bei Gaesten, sonst nur die eigene, noch offene Einladung.
 *
 * @module api
 */

import { NextRequest } from 'next/server'
import { mitAnmeldung } from '@/lib/library-access/einladung/route-hilfe'
import { nimmEinladungZurueck } from '@/lib/library-access/einladung/zurueckziehen'

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string; einladungId: string }> }) {
  const { id: libraryId, einladungId } = await params
  return mitAnmeldung('Das Zurückziehen', async (person) => ({ ergebnis: await nimmEinladungZurueck(libraryId, einladungId, person.email) }))
}
