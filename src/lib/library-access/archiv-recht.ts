/**
 * @fileoverview Archivsperre in Routen, die Archivinhalte ohne Speicherzugang
 * ausliefern (Berichte und Twin-Stände aus der Datenbank).
 *
 * Wer nur Felder pflegt (`istArchivGesperrt`), bekommt 403. Der Speicherzugang
 * selbst ist in `getServerProvider` gesperrt.
 */

import 'server-only'
import { NextResponse } from 'next/server'
import { ArchivGesperrtFehler, istArchivGesperrt } from '@/lib/repositories/library-feldpflege'

/** `null`, wenn die Person das Archiv lesen darf; sonst die Antwort 403. */
export async function archivSperreAntwort(libraryId: string, userEmail: string): Promise<NextResponse | null> {
  if (!(await istArchivGesperrt(libraryId, userEmail))) return null
  return NextResponse.json({ error: new ArchivGesperrtFehler().message, code: 'archiv_gesperrt' }, { status: 403 })
}
