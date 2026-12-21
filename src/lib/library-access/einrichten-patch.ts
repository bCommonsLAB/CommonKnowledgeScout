/**
 * @fileoverview Library-Einstellungen speichern als Owner ODER als
 * Prozessbegleitung (Vorhaben 5, Welle BR6) — fuer `PATCH /api/libraries/[id]`.
 *
 * Der Owner findet die Library im eigenen Nutzer-Dokument und darf alles.
 * Die Prozessbegleitung findet sie im Dokument des Owners, schreibt auch
 * dorthin (`speicherEmailFuerEinrichten`) und darf nur Felder der Stufe
 * `einrichten` aendern (`geaenderteOwnerFelder`); sonst 403 mit den Feldern.
 */

import 'server-only'
import { NextResponse } from 'next/server'
import { LibraryService, preserveMaskedSecrets } from '@/lib/services/library-service'
import { canReadLibrary } from '@/lib/repositories/library-members-repo'
import { darfEinrichten, speicherEmailFuerEinrichten } from '@/lib/repositories/library-prozessbegleitung'
import type { Library } from '@/types/library'
import { geaenderteOwnerFelder } from './einrichten-felder'

export interface PatchZiel {
  library: Library
  /** In dessen Nutzer-Dokument wird gespeichert (Owner). */
  speicherEmail: string
  istOwner: boolean
}

/** Die Library zum Aendern, oder die Antwort (404/403), wenn die Person sie nicht einrichten darf. */
export async function ladePatchZiel(userEmail: string, libraryId: string): Promise<PatchZiel | { antwort: NextResponse }> {
  const service = LibraryService.getInstance()
  const eigene = (await service.getUserLibraries(userEmail)).find((lib) => lib.id === libraryId)
  if (eigene) return { library: eigene, speicherEmail: userEmail, istOwner: true }
  if (!(await darfEinrichten(libraryId, userEmail))) {
    if (await canReadLibrary(libraryId, userEmail)) {
      return {
        antwort: NextResponse.json(
          { error: 'Die Einstellungen dieser Library ändern der Owner und die Prozessbegleitung.', code: 'stufe_einrichten' },
          { status: 403 },
        ),
      }
    }
    return { antwort: NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 }) }
  }
  const speicherEmail = await speicherEmailFuerEinrichten(libraryId, userEmail)
  const library = (await service.getUserLibraries(speicherEmail)).find((lib) => lib.id === libraryId)
  if (!library) throw new Error(`Library ${libraryId} im Dokument des Owners nicht gefunden — nichts gespeichert`)
  return { library, speicherEmail, istOwner: false }
}

/** 403 fuer die Prozessbegleitung, wenn der Aufruf Owner-Felder aendern wuerde; sonst `null`. */
export function begleitungsSperre(ziel: PatchZiel, neu: Library): NextResponse | null {
  if (ziel.istOwner) return null
  const felder = geaenderteOwnerFelder(ziel.library, preserveMaskedSecrets(neu, ziel.library))
  if (felder.length === 0) return null
  return NextResponse.json(
    {
      error: `Das macht die Gastgeberin (Owner): ${felder.join(', ')}. Als Prozessbegleitung änderst du nur Einstellungen zum Begleiten — nichts gespeichert.`,
      code: 'stufe_owner',
      felder,
    },
    { status: 403 },
  )
}
