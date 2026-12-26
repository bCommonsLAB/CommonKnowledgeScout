/**
 * @fileoverview Stufe `mitgestalten` in den App-Routen (Gegenstueck zu `einrichten-recht.ts`).
 *
 * Eine Antwort-Hilfe fuer Route-Handler: Wer nur lesen darf, aendert nichts und
 * startet keine kostenpflichtige Verarbeitung. Die Pruefung selbst ist
 * `isCoCreatorOrOwner`, dieselbe wie an der Bruecke. Wer die Library nicht
 * lesen darf, bekommt 404 wie bei einer unbekannten Library: Ihre Existenz
 * bleibt verborgen.
 */

import 'server-only'
import { NextResponse } from 'next/server'
import { canReadLibrary, isCoCreatorOrOwner } from '@/lib/repositories/library-members-repo'

/** `null`, wenn die Person mitgestalten darf; sonst die Antwort 403 (nur Lesen) oder 404 (kein Zugang). */
export async function mitgestaltenRechtAntwort(userEmail: string, libraryId: string, was: string): Promise<NextResponse | null> {
  if (await isCoCreatorOrOwner(libraryId, userEmail)) return null
  if (await canReadLibrary(libraryId, userEmail)) {
    return NextResponse.json(
      { error: `${was} dürfen nur Owner und Co-Creators dieser Library.`, code: 'stufe_mitgestalten' },
      { status: 403 },
    )
  }
  return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
}
