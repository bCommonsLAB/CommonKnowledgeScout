/**
 * @fileoverview Stufe `einrichten` in den App-Routen (Vorhaben 5, Welle BR6).
 *
 * Eine Antwort-Hilfe fuer Route-Handler, damit alle Begleiten-Routen
 * (Index, Neuberechnungen, Sprachfassungen, Vorlagen) dieselbe Pruefung
 * (`darfEinrichten`) und denselben Klartext haben. Wer die Library nicht
 * lesen darf, bekommt „kein Zugriff“ — die Existenz der Library bleibt
 * verborgen.
 */

import 'server-only'
import { NextResponse } from 'next/server'
import { canReadLibrary } from '@/lib/repositories/library-members-repo'
import { darfEinrichten } from '@/lib/repositories/library-prozessbegleitung'

/** Klartext der 403-Antwort fuer `was` (z. B. „Den Suchindex neu aufbauen“). */
export function einrichtenFehlertext(was: string): string {
  return `${was} gehört zum Begleiten der Library (Stufe „einrichten“) — das dürfen der Owner und die Prozessbegleitung.`
}

/** `null`, wenn die Person einrichten darf; sonst die 403-Antwort. */
export async function einrichtenRechtAntwort(userEmail: string, libraryId: string, was: string): Promise<NextResponse | null> {
  if (await darfEinrichten(libraryId, userEmail)) return null
  if (await canReadLibrary(libraryId, userEmail)) {
    return NextResponse.json({ error: einrichtenFehlertext(was), code: 'stufe_einrichten' }, { status: 403 })
  }
  return NextResponse.json({ error: 'Kein Zugriff auf diese Library' }, { status: 403 })
}
