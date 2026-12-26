/**
 * @fileoverview „Wer ist dabei?“ (Owner 26.12.2026): Namen und Rollen fuer alle,
 * die selbst dabei sind. Ohne Anmeldung 401, ohne Zugang 404 — auch bei
 * oeffentlichen Libraries. Rechte und Form: `lib/library-access/dabei.ts`.
 *
 * @module api
 */

import { NextRequest } from 'next/server'
import { werIstDabei } from '@/lib/library-access/dabei'
import { mitAnmeldung } from '@/lib/library-access/einladung/route-hilfe'

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: libraryId } = await params
  return mitAnmeldung('Die Liste laden', (person) => werIstDabei(libraryId, person.email))
}
