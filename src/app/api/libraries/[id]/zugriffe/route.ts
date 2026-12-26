/**
 * @fileoverview „Wer hat Zugriff?“ einer Library.
 *
 * GET zeigt den letzten Stand (alle, die dabei sind; Umfang je Rolle), POST liest
 * die Freigaben neu (Owner, Co-Creators). Ohne Anmeldung 401, Fremde 404, auch
 * bei oeffentlichen Libraries. Rechte und Form: `lib/library-access/zugriffe`.
 *
 * @module api
 */

import { NextRequest } from 'next/server'
import { mitAnmeldung } from '@/lib/library-access/einladung/route-hilfe'
import { pruefeUndZeige, werHatZugriff } from '@/lib/library-access/zugriffe'

interface Kontext { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: Kontext) {
  const { id: libraryId } = await params
  return mitAnmeldung('Die Seite laden', (person) => werHatZugriff(libraryId, person.email))
}

export async function POST(_request: NextRequest, { params }: Kontext) {
  const { id: libraryId } = await params
  return mitAnmeldung('Das Prüfen', (person) => pruefeUndZeige(libraryId, person.email))
}
